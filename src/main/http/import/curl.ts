import type {
  HttpAuth,
  HttpFormDataEntry,
  HttpHeaderEntry,
  HttpMethod,
} from '../../types/http'
import type {
  HttpImportCollection,
  HttpImportFile,
  HttpImportRequest,
  HttpImportResult,
  HttpImportWarning,
} from './types'
import { Buffer } from 'node:buffer'
import { looksLikeCurlCommand } from '../../../shared/httpCurl'
import { importCountLimit, importFileLimit } from './limits'
import {
  addWarning,
  createEmptyRequestParts,
  normalizeEntries,
  normalizeHttpMethod,
  normalizeImportName,
  resolveAuthConflict,
  splitUrlAndQuery,
} from './normalize'

interface TokenizedCommand {
  titleHint?: string
  tokens: string[]
}

interface DataArgument {
  isFileCandidate: boolean
  isJson?: boolean
  kind: 'raw' | 'urlencode'
  value: string
}

interface FormArgument {
  allowFilePrefix: boolean
  value: string
}

const CURL_EXTENSIONS = ['.curl', '.sh', '.txt']

const SILENT_BOOLEAN_FLAGS = new Set([
  '--compressed',
  '-s',
  '--silent',
  '-S',
  '--show-error',
  '-i',
  '--include',
  '-v',
  '--verbose',
  '-L',
  '--location',
  '--location-trusted',
  '--http1.0',
  '--http1.1',
  '--http2',
  '--http2-prior-knowledge',
  '--http3',
  '-N',
  '--no-buffer',
  '-f',
  '--fail',
  '--fail-with-body',
  '-4',
  '--ipv4',
  '-6',
  '--ipv6',
  '--raw',
  '--tr-encoding',
  '--anyauth',
  '--basic',
  '--create-dirs',
  '--globoff',
  '-g',
  '-q',
])

const WARNED_BOOLEAN_FLAGS = new Set([
  '-k',
  '--insecure',
  '--digest',
  '--ntlm',
  '--negotiate',
])

const WARNED_VALUED_FLAGS = new Set([
  '-x',
  '--proxy',
  '-U',
  '--proxy-user',
  '-E',
  '--cert',
  '--key',
  '--cacert',
  '-T',
  '--upload-file',
  '-o',
  '--output',
  '-c',
  '--cookie-jar',
  '-m',
  '--max-time',
  '--connect-timeout',
  '--connect-to',
  '--resolve',
  '--interface',
  '--retry',
  '--retry-delay',
  '--retry-max-time',
  '--max-redirs',
  '-w',
  '--write-out',
  '-D',
  '--dump-header',
  '--unix-socket',
  '--abstract-unix-socket',
  '--proxy-header',
  '--noproxy',
  '--doh-url',
  '--limit-rate',
  '--keepalive-time',
  '--pinnedpubkey',
  '--proto',
  '--tls-max',
  '--dns-servers',
  '-r',
  '--range',
  '-z',
  '--time-cond',
])

const SHORT_VALUED_FLAGS = new Set([
  'X',
  'H',
  'd',
  'u',
  'F',
  'A',
  'e',
  'b',
  'x',
  'U',
  'E',
  'T',
  'o',
  'c',
  'm',
  'r',
  'w',
  'z',
  'D',
])

function isCurlFile(file: HttpImportFile): boolean {
  const lower = file.name.toLowerCase()
  return CURL_EXTENSIONS.some(ext => lower.endsWith(ext))
}

function isCmdCurl(input: string): boolean {
  return (
    /\^\r?\n/.test(input)
    || /^\s*(?:\$\s*)?curl(?:\.exe)?\b[^\n]*\^"/im.test(input)
  )
}

function normalizeCmdCurl(input: string): string {
  const caretToken = '\u0000CURL_CARET\u0000'
  return input
    .replace(/\r\n?/g, '\n')
    .replaceAll('^^', caretToken)
    .replace(/\^\n/g, '')
    .replaceAll('^\\^"', '\\"')
    .replaceAll('\\^"', '\\"')
    .replaceAll('^"', '"')
    .replace(/\^([&|<>%(){}!])/g, '$1')
    .replaceAll(caretToken, '^')
}

function decodeAnsiCEscape(
  source: string,
  index: number,
): { value: string, nextIndex: number } {
  const ch = source[index]
  if (ch === undefined)
    return { nextIndex: index, value: '\\' }

  const simple: Record<string, string> = {
    '\'': '\'',
    '"': '"',
    '\\': '\\',
    'a': '\x07',
    'b': '\b',
    'e': '\x1B',
    'E': '\x1B',
    'f': '\f',
    'n': '\n',
    'r': '\r',
    't': '\t',
    'v': '\v',
  }
  if (ch in simple)
    return { nextIndex: index + 1, value: simple[ch]! }

  if (ch === 'x') {
    const hex = source.slice(index + 1, index + 3).match(/^[0-9a-f]{1,2}/i)
    if (hex) {
      return {
        nextIndex: index + 1 + hex[0].length,
        value: String.fromCharCode(Number.parseInt(hex[0], 16)),
      }
    }
  }

  if (ch === 'u' || ch === 'U') {
    const maxLen = ch === 'u' ? 4 : 8
    const hex = source
      .slice(index + 1, index + 1 + maxLen)
      .match(new RegExp(`^[0-9a-f]{1,${maxLen}}`, 'i'))
    if (hex) {
      const codePoint = Number.parseInt(hex[0], 16)
      if (codePoint <= 0x10FFFF) {
        return {
          nextIndex: index + 1 + hex[0].length,
          value: String.fromCodePoint(codePoint),
        }
      }
    }
  }

  if (ch >= '0' && ch <= '7') {
    const oct = source.slice(index, index + 3).match(/^[0-7]{1,3}/)
    if (oct) {
      return {
        nextIndex: index + oct[0].length,
        value: String.fromCharCode(Number.parseInt(oct[0], 8) & 0xFF),
      }
    }
  }

  return { nextIndex: index + 1, value: `\\${ch}` }
}

function tokenizeCurlInput(rawInput: string): TokenizedCommand[] {
  const input = (isCmdCurl(rawInput) ? normalizeCmdCurl(rawInput) : rawInput)
    .replace(/\r\n?/g, '\n')

  const commands: TokenizedCommand[] = []
  let currentTokens: string[] = []
  let pendingTitle: string | undefined
  let currentTitle: string | undefined
  let i = 0

  const flushCommand = () => {
    if (currentTokens.length > 0) {
      if (currentTokens[0] === '$' && currentTokens.length > 1) {
        currentTokens = currentTokens.slice(1)
      }
      commands.push({
        ...(currentTitle ? { titleHint: currentTitle } : {}),
        tokens: currentTokens,
      })
      currentTokens = []
      currentTitle = undefined
    }
  }

  while (i < input.length) {
    const ch = input[i]!

    if (ch === ' ' || ch === '\t') {
      i += 1
      continue
    }

    if (ch === '\n') {
      flushCommand()
      i += 1
      continue
    }

    if (ch === ';') {
      flushCommand()
      pendingTitle = undefined
      i += 1
      continue
    }

    if (ch === '&' && input[i + 1] === '&') {
      flushCommand()
      pendingTitle = undefined
      i += 2
      continue
    }

    if (ch === '|') {
      flushCommand()
      pendingTitle = undefined
      i += input[i + 1] === '|' ? 2 : 1
      continue
    }

    if (ch === '>') {
      flushCommand()
      pendingTitle = undefined
      i += input[i + 1] === '>' ? 2 : 1
      continue
    }

    if (ch >= '0' && ch <= '9' && input[i + 1] === '>') {
      flushCommand()
      pendingTitle = undefined
      i += input[i + 2] === '>' ? 3 : 2
      if (input[i] === '&' && input[i + 1] !== undefined && input[i + 1]! >= '0' && input[i + 1]! <= '9')
        i += 2
      continue
    }

    if (ch === '\\' && input[i + 1] === '\n') {
      i += 2
      continue
    }

    if (ch === '#') {
      const lineEnd = input.indexOf('\n', i)
      const rawComment = lineEnd === -1 ? input.slice(i) : input.slice(i, lineEnd)
      i = lineEnd === -1 ? input.length : lineEnd
      if (!rawComment.startsWith('#!')) {
        const cleaned = rawComment.replace(/^#+\s*/, '').trim()
        if (cleaned)
          pendingTitle = cleaned
      }
      continue
    }

    let token = ''
    let hasToken = false

    while (i < input.length) {
      const c = input[i]!

      if (c === ' ' || c === '\t' || c === '\n' || c === ';')
        break
      if (c === '&' && input[i + 1] === '&')
        break
      if (c === '|')
        break
      if (c === '>' && token.lastIndexOf('<') <= token.lastIndexOf('>'))
        break

      if (c === '\\') {
        if (input[i + 1] === '\n') {
          i += 2
          continue
        }
        hasToken = true
        if (i + 1 < input.length) {
          token += input[i + 1]
          i += 2
        }
        else {
          i += 1
        }
        continue
      }

      if (c === '\'') {
        hasToken = true
        i += 1
        const closeIndex = input.indexOf('\'', i)
        if (closeIndex === -1)
          throw new Error('spaces.http.import.curlErrors.unterminatedQuote')
        token += input.slice(i, closeIndex)
        i = closeIndex + 1
        continue
      }

      if (c === '$' && input[i + 1] === '\'') {
        hasToken = true
        i += 2
        let closed = false
        while (i < input.length) {
          const inner = input[i]!
          if (inner === '\'') {
            closed = true
            i += 1
            break
          }
          if (inner === '\\') {
            const decoded = decodeAnsiCEscape(input, i + 1)
            token += decoded.value
            i = decoded.nextIndex
          }
          else {
            token += inner
            i += 1
          }
        }
        if (!closed)
          throw new Error('spaces.http.import.curlErrors.unterminatedQuote')
        continue
      }

      if (c === '"') {
        hasToken = true
        i += 1
        let closed = false
        while (i < input.length) {
          const inner = input[i]!
          if (inner === '"') {
            closed = true
            i += 1
            break
          }
          if (inner === '\\') {
            const next = input[i + 1]
            if (next === '\n') {
              i += 2
            }
            else if (next === '"' || next === '\\' || next === '$' || next === '`') {
              token += next
              i += 2
            }
            else if (next !== undefined) {
              token += `\\${next}`
              i += 2
            }
            else {
              i += 1
            }
          }
          else {
            token += inner
            i += 1
          }
        }
        if (!closed)
          throw new Error('spaces.http.import.curlErrors.unterminatedQuote')
        continue
      }

      hasToken = true
      token += c
      i += 1
    }

    if (hasToken) {
      if (currentTokens.length === 0 && pendingTitle) {
        currentTitle = pendingTitle
        pendingTitle = undefined
      }
      currentTokens.push(token)
    }
  }

  flushCommand()
  return commands
}

function isCurlBinaryToken(token: string): boolean {
  const base = (token.replaceAll('\\', '/').split('/').pop() ?? '').toLowerCase()
  return base === 'curl' || base === 'curl.exe'
}

function decodeFormPart(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '))
  }
  catch {
    return value
  }
}

function parseFormKeyValue(
  raw: string,
  decodeValues: boolean,
): Array<{ key: string, value: string }> {
  if (!raw)
    return []
  return raw
    .split('&')
    .filter(Boolean)
    .map((segment) => {
      const eqIndex = segment.indexOf('=')
      if (eqIndex === -1) {
        return {
          key: decodeValues ? decodeFormPart(segment) : segment,
          value: '',
        }
      }
      const key = segment.slice(0, eqIndex)
      const value = segment.slice(eqIndex + 1)
      return {
        key: decodeValues ? decodeFormPart(key) : key,
        value: decodeValues ? decodeFormPart(value) : value,
      }
    })
}

function parseUrlencodeEntry(
  raw: string,
  source: string,
  warnings: HttpImportWarning[],
): { key: string, value: string } | null {
  const eqIndex = raw.indexOf('=')
  const atIndex = raw.indexOf('@')
  if (atIndex !== -1 && (eqIndex === -1 || atIndex < eqIndex)) {
    addWarning(
      warnings,
      source,
      'File input in --data-urlencode is not supported and was skipped',
    )
    return null
  }
  if (eqIndex === -1) {
    return { key: raw, value: '' }
  }
  return {
    key: raw.slice(0, eqIndex),
    value: raw.slice(eqIndex + 1),
  }
}

function parseHeaderString(
  raw: string,
  source: string,
  warnings: HttpImportWarning[],
): HttpHeaderEntry | null {
  const colonIndex = raw.indexOf(':')
  if (colonIndex > 0) {
    return {
      key: raw.slice(0, colonIndex).trim(),
      value: raw.slice(colonIndex + 1).trimStart(),
    }
  }

  const trimmed = raw.trim()
  if (trimmed.endsWith(';') && trimmed.length > 1) {
    return {
      key: trimmed.slice(0, -1).trim(),
      value: '',
    }
  }

  addWarning(warnings, source, `Invalid header "${raw}" skipped`)
  return null
}

function parseMultipartField(
  entry: FormArgument,
  source: string,
  warnings: HttpImportWarning[],
): HttpFormDataEntry | null {
  const eqIndex = entry.value.indexOf('=')
  if (eqIndex <= 0) {
    addWarning(warnings, source, `Invalid form field "${entry.value}" skipped`)
    return null
  }

  const key = entry.value.slice(0, eqIndex).trim()
  const rawValue = entry.value.slice(eqIndex + 1)

  if (entry.allowFilePrefix && rawValue.startsWith('@')) {
    const rest = rawValue.slice(1)
    let filePath = rest
    let hasAttributes = false

    if (rest.startsWith('"')) {
      let parsedPath = ''
      let closed = false
      let idx = 1
      while (idx < rest.length) {
        const ch = rest[idx]!
        if (ch === '"') {
          closed = true
          idx += 1
          break
        }
        if (ch === '\\' && idx + 1 < rest.length) {
          parsedPath += rest[idx + 1]
          idx += 2
        }
        else {
          parsedPath += ch
          idx += 1
        }
      }
      if (closed) {
        filePath = parsedPath
        hasAttributes = rest.slice(idx).trim().startsWith(';')
      }
    }
    else {
      const semiIndex = rest.indexOf(';')
      if (semiIndex !== -1) {
        filePath = rest.slice(0, semiIndex)
        hasAttributes = true
      }
    }

    if (hasAttributes) {
      addWarning(
        warnings,
        source,
        `Multipart attributes on field "${key}" were omitted`,
      )
    }

    if (filePath) {
      addWarning(
        warnings,
        source,
        `Local file path on multipart field "${key}" was cleared; reselect file before sending`,
      )
    }

    return { key, type: 'file', value: '' }
  }

  if (entry.allowFilePrefix && rawValue.startsWith('<')) {
    addWarning(
      warnings,
      source,
      `File content field "${key}=<..." kept as text; reselect file if needed`,
    )
  }

  return { key, type: 'text', value: rawValue }
}

function looksLikeFormUrlencodedPayload(body: string): boolean {
  if (!body || body.includes('\n') || body.includes('\r'))
    return false
  const trimmed = body.trim()
  if (
    trimmed.startsWith('{')
    || trimmed.startsWith('[')
    || trimmed.startsWith('<')
  ) {
    return false
  }
  const segments = body.split('&').filter(Boolean)
  if (segments.length === 0)
    return false
  return segments.every((segment) => {
    const eqIndex = segment.indexOf('=')
    if (eqIndex <= 0)
      return false
    const key = segment.slice(0, eqIndex)
    return !/\s/.test(key)
  })
}

function looksLikeJsonPayload(body: string): boolean {
  const trimmed = body.trim()
  if (
    !(
      (trimmed.startsWith('{') && trimmed.endsWith('}'))
      || (trimmed.startsWith('[') && trimmed.endsWith(']'))
    )
  ) {
    return false
  }
  try {
    JSON.parse(trimmed)
    return true
  }
  catch {
    return false
  }
}

function resolveBodyFromData(
  dataArgs: DataArgument[],
  headers: HttpHeaderEntry[],
  source: string,
  warnings: HttpImportWarning[],
): Pick<HttpImportRequest, 'body' | 'bodyType' | 'formData'> {
  if (dataArgs.length === 0)
    return { body: null, bodyType: 'none', formData: [] }

  if (
    dataArgs.length === 1
    && dataArgs[0]!.isFileCandidate
    && dataArgs[0]!.value.startsWith('@')
    && dataArgs[0]!.value.length > 1
  ) {
    addWarning(
      warnings,
      source,
      'Local file body path was cleared; reselect file before sending',
    )
    return {
      body: '',
      bodyType: 'binary',
      formData: [],
    }
  }

  if (
    dataArgs.length > 1
    && dataArgs.some(
      item =>
        item.isFileCandidate
        && item.value.startsWith('@')
        && item.value.length > 1,
    )
  ) {
    addWarning(
      warnings,
      source,
      'Local file body path in multi-part data was kept as literal text',
    )
  }

  const contentTypeHeader = headers
    .find(h => h.enabled !== false && h.key.toLowerCase() === 'content-type')
    ?.value
    .split(';')[0]
    ?.trim()
    .toLowerCase()

  const buildFormEntries = (): HttpFormDataEntry[] => {
    const entries: HttpFormDataEntry[] = []
    for (const item of dataArgs) {
      if (item.kind === 'urlencode') {
        const parsed = parseUrlencodeEntry(item.value, source, warnings)
        if (!parsed)
          continue
        if (!parsed.key.trim()) {
          addWarning(warnings, source, 'Skipped entry with empty key')
          continue
        }
        entries.push({ key: parsed.key, type: 'text', value: parsed.value })
      }
      else {
        for (const pair of parseFormKeyValue(item.value, true)) {
          if (!pair.key.trim()) {
            addWarning(warnings, source, 'Skipped entry with empty key')
            continue
          }
          entries.push({ key: pair.key, type: 'text', value: pair.value })
        }
      }
    }
    return entries
  }

  const buildJoinedBody = (): string => {
    return dataArgs
      .map((item) => {
        if (item.kind === 'urlencode') {
          const parsed = parseUrlencodeEntry(item.value, source, warnings)
          if (!parsed)
            return ''
          return parsed.key
            ? `${encodeURIComponent(parsed.key)}=${encodeURIComponent(parsed.value)}`
            : encodeURIComponent(parsed.value)
        }
        return item.value
      })
      .filter(part => part !== '')
      .join('&')
  }

  if (dataArgs.some(item => item.isJson)) {
    return { body: buildJoinedBody(), bodyType: 'json', formData: [] }
  }

  if (contentTypeHeader) {
    if (
      contentTypeHeader === 'application/json'
      || contentTypeHeader.endsWith('+json')
    ) {
      return { body: buildJoinedBody(), bodyType: 'json', formData: [] }
    }
    if (contentTypeHeader === 'application/x-www-form-urlencoded') {
      return {
        body: null,
        bodyType: 'form-urlencoded',
        formData: buildFormEntries(),
      }
    }
    if (
      contentTypeHeader.startsWith('text/')
      || contentTypeHeader.includes('xml')
      || contentTypeHeader.includes('javascript')
      || contentTypeHeader.includes('yaml')
    ) {
      return { body: buildJoinedBody(), bodyType: 'text', formData: [] }
    }
  }

  if (dataArgs.every(item => item.kind === 'urlencode')) {
    return {
      body: null,
      bodyType: 'form-urlencoded',
      formData: buildFormEntries(),
    }
  }

  const joined = buildJoinedBody()
  if (looksLikeJsonPayload(joined)) {
    return { body: joined, bodyType: 'json', formData: [] }
  }

  if (looksLikeFormUrlencodedPayload(joined)) {
    return {
      body: null,
      bodyType: 'form-urlencoded',
      formData: buildFormEntries(),
    }
  }

  return { body: joined, bodyType: 'text', formData: [] }
}

function deriveRequestName(
  method: HttpMethod,
  url: string,
  titleHint?: string,
): string {
  if (titleHint)
    return normalizeImportName(titleHint, 'Imported request')

  try {
    const parsed = new URL(url.includes('://') ? url : `http://${url}`)
    const path = parsed.pathname.replace(/^\/+|\/+$/g, '')
    const suffix = path ? `${parsed.host} ${path}` : parsed.host
    return normalizeImportName(`${method} ${suffix}`, `${method} request`)
  }
  catch {
    return normalizeImportName(`${method} ${url}`, `${method} request`)
  }
}

function deriveCollectionName(requests: HttpImportRequest[]): string {
  const hosts = new Set<string>()
  for (const request of requests) {
    try {
      const parsed = new URL(
        request.url.includes('://') ? request.url : `http://${request.url}`,
      )
      if (parsed.host)
        hosts.add(parsed.host)
    }
    catch {
      // Ignore unparseable template URLs when inferring host.
    }
  }
  if (hosts.size === 1) {
    const [host] = hosts
    return normalizeImportName(`cURL (${host})`, 'cURL Import')
  }
  return 'cURL Import'
}

function parseSingleCurlCommand(
  cmd: TokenizedCommand,
  source: string,
  warnings: HttpImportWarning[],
): { errorKey?: string, request: HttpImportRequest | null } {
  const tokens = cmd.tokens
  if (!tokens.length || !isCurlBinaryToken(tokens[0]!)) {
    return { errorKey: 'spaces.http.import.curlErrors.notCurl', request: null }
  }

  let explicitMethod: string | undefined
  let useGet = false
  let useHead = false
  let rawUrl: string | undefined
  let auth: HttpAuth = { type: 'none' }
  const headers: Array<HttpHeaderEntry & { isDefault?: boolean }> = []
  const dataArgs: DataArgument[] = []
  const formArgs: FormArgument[] = []
  let positionalOnly = false

  const setDefaultHeader = (key: string, value: string, replace = true) => {
    const lowerKey = key.toLowerCase()
    const existingIndex = headers.findIndex(
      header => header.isDefault && header.key.toLowerCase() === lowerKey,
    )
    if (existingIndex !== -1) {
      if (replace)
        headers[existingIndex] = { isDefault: true, key, value }
      return
    }
    headers.push({ isDefault: true, key, value })
  }

  const consumeArg = (
    inlineValue: string | undefined,
    index: number,
    flag: string,
  ): { nextIndex: number, value: string | null } => {
    if (inlineValue !== undefined)
      return { nextIndex: index, value: inlineValue }
    if (index + 1 < tokens.length)
      return { nextIndex: index + 1, value: tokens[index + 1]! }
    addWarning(warnings, source, `Flag "${flag}" missing value`)
    return { nextIndex: index, value: null }
  }

  const handleFlagWithValue = (
    flag: string,
    inlineValue: string | undefined,
    index: number,
  ): number => {
    const consumed = consumeArg(inlineValue, index, flag)
    if (consumed.value === null)
      return consumed.nextIndex
    const value = consumed.value

    if (flag === '-X' || flag === '--request') {
      explicitMethod = value
    }
    else if (flag === '--url') {
      if (!rawUrl)
        rawUrl = value
      else
        addWarning(warnings, source, `Additional URL "${value}" ignored`)
    }
    else if (flag === '-H' || flag === '--header') {
      const parsed = parseHeaderString(value, source, warnings)
      if (parsed)
        headers.push(parsed)
    }
    else if (flag === '-A' || flag === '--user-agent') {
      setDefaultHeader('User-Agent', value)
    }
    else if (flag === '-e' || flag === '--referer') {
      setDefaultHeader('Referer', value)
    }
    else if (flag === '-b' || flag === '--cookie') {
      if (value.includes('=')) {
        headers.push({ key: 'Cookie', value })
      }
      else {
        addWarning(
          warnings,
          source,
          `Cookie file "${value}" skipped; pass inline key=value cookies instead`,
        )
      }
    }
    else if (flag === '-u' || flag === '--user') {
      const colonIndex = value.indexOf(':')
      auth = colonIndex === -1
        ? { password: '', type: 'basic', username: value }
        : {
            password: value.slice(colonIndex + 1),
            type: 'basic',
            username: value.slice(0, colonIndex),
          }
    }
    else if (flag === '--oauth2-bearer') {
      auth = { token: value, type: 'bearer' }
    }
    else if (flag === '-d' || flag === '--data' || flag === '--data-ascii') {
      dataArgs.push({ isFileCandidate: true, kind: 'raw', value })
    }
    else if (flag === '--data-binary') {
      dataArgs.push({ isFileCandidate: true, kind: 'raw', value })
    }
    else if (flag === '--data-raw') {
      dataArgs.push({ isFileCandidate: false, kind: 'raw', value })
    }
    else if (flag === '--data-urlencode') {
      dataArgs.push({ isFileCandidate: false, kind: 'urlencode', value })
    }
    else if (flag === '--json') {
      dataArgs.push({ isFileCandidate: true, isJson: true, kind: 'raw', value })
      setDefaultHeader('Accept', 'application/json', false)
    }
    else if (flag === '-F' || flag === '--form') {
      formArgs.push({ allowFilePrefix: true, value })
    }
    else if (flag === '--form-string') {
      formArgs.push({ allowFilePrefix: false, value })
    }
    else if (WARNED_VALUED_FLAGS.has(flag)) {
      addWarning(warnings, source, `Flag "${flag}" is not supported and was skipped`)
    }

    return consumed.nextIndex
  }

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i]!

    if (positionalOnly) {
      if (!rawUrl)
        rawUrl = token
      else
        addWarning(warnings, source, `Additional URL "${token}" ignored`)
      continue
    }

    if (token === '--') {
      positionalOnly = true
      continue
    }

    if (!token.startsWith('-') || token === '-') {
      if (!rawUrl)
        rawUrl = token
      else
        addWarning(warnings, source, `Additional URL "${token}" ignored`)
      continue
    }

    if (token.startsWith('--')) {
      const eqIndex = token.indexOf('=')
      const flag = eqIndex === -1 ? token : token.slice(0, eqIndex)
      const inlineValue = eqIndex === -1 ? undefined : token.slice(eqIndex + 1)

      if (flag === '--get') {
        useGet = true
      }
      else if (flag === '--head') {
        useHead = true
      }
      else if (SILENT_BOOLEAN_FLAGS.has(flag)) {
        // Ignored benign curl flag.
      }
      else if (WARNED_BOOLEAN_FLAGS.has(flag)) {
        addWarning(warnings, source, `Flag "${flag}" is not supported and was skipped`)
      }
      else if (
        flag === '--request'
        || flag === '--url'
        || flag === '--header'
        || flag === '--user-agent'
        || flag === '--referer'
        || flag === '--cookie'
        || flag === '--user'
        || flag === '--oauth2-bearer'
        || flag === '--data'
        || flag === '--data-ascii'
        || flag === '--data-raw'
        || flag === '--data-binary'
        || flag === '--data-urlencode'
        || flag === '--json'
        || flag === '--form'
        || flag === '--form-string'
        || WARNED_VALUED_FLAGS.has(flag)
      ) {
        i = handleFlagWithValue(flag, inlineValue, i)
      }
      else {
        addWarning(warnings, source, `Unsupported flag "${flag}" ignored`)
      }
      continue
    }

    // Short flags: either `-XPOST`, `-X POST`, or combined boolean flags like `-sSL` / `-sXPOST`.
    let charIndex = 1
    while (charIndex < token.length) {
      const ch = token[charIndex]!
      const flag = `-${ch}`

      if (SHORT_VALUED_FLAGS.has(ch)) {
        const inlineValue
          = charIndex + 1 < token.length ? token.slice(charIndex + 1) : undefined
        i = handleFlagWithValue(flag, inlineValue, i)
        break
      }

      if (ch === 'G') {
        useGet = true
      }
      else if (ch === 'I') {
        useHead = true
      }
      else if (SILENT_BOOLEAN_FLAGS.has(flag)) {
        // Ignored benign short curl flag.
      }
      else if (WARNED_BOOLEAN_FLAGS.has(flag)) {
        addWarning(warnings, source, `Flag "${flag}" is not supported and was skipped`)
      }
      else {
        addWarning(warnings, source, `Unsupported flag "${flag}" ignored`)
      }
      charIndex += 1
    }
  }

  if (!rawUrl) {
    return {
      errorKey: 'spaces.http.import.curlErrors.missingUrl',
      request: null,
    }
  }

  const hasBodyInput = dataArgs.length > 0 || formArgs.length > 0
  let resolvedMethodRaw: string
  if (explicitMethod)
    resolvedMethodRaw = explicitMethod
  else if (useHead)
    resolvedMethodRaw = 'HEAD'
  else if (useGet)
    resolvedMethodRaw = 'GET'
  else if (hasBodyInput)
    resolvedMethodRaw = 'POST'
  else
    resolvedMethodRaw = 'GET'

  const method = normalizeHttpMethod(resolvedMethodRaw, source, warnings)
  if (!method) {
    return {
      errorKey: 'spaces.http.import.curlErrors.unsupportedMethod',
      request: null,
    }
  }

  const explicitHeaderKeys = new Set(
    headers
      .filter(header => !header.isDefault)
      .map(header => header.key.toLowerCase()),
  )
  const resolvedHeaders: HttpHeaderEntry[] = headers
    .filter(
      header =>
        !header.isDefault || !explicitHeaderKeys.has(header.key.toLowerCase()),
    )
    .map(({ isDefault: _isDefault, ...header }) => header)
  const normalizedHeaders = normalizeEntries(resolvedHeaders, source, warnings)
  const resolvedAuth = resolveAuthConflict(
    normalizedHeaders,
    auth,
    source,
    warnings,
  )
  const parsedUrl = splitUrlAndQuery(rawUrl)
  const queryEntries = [...parsedUrl.query]

  let bodyResult: Pick<HttpImportRequest, 'body' | 'bodyType' | 'formData'> = {
    body: null,
    bodyType: 'none',
    formData: [],
  }

  if (useGet && dataArgs.length > 0) {
    for (const item of dataArgs) {
      if (item.kind === 'urlencode') {
        const entry = parseUrlencodeEntry(item.value, source, warnings)
        if (entry)
          queryEntries.push(entry)
      }
      else {
        queryEntries.push(...parseFormKeyValue(item.value, true))
      }
    }
    if (formArgs.length > 0) {
      addWarning(warnings, source, 'Multipart form fields skipped with --get')
    }
  }
  else if (formArgs.length > 0) {
    if (dataArgs.length > 0) {
      addWarning(
        warnings,
        source,
        'Both -d/--data and -F/--form provided; multipart form kept',
      )
    }
    const formData = formArgs
      .map(entry => parseMultipartField(entry, source, warnings))
      .filter((entry): entry is HttpFormDataEntry => entry !== null)
    bodyResult = {
      body: null,
      bodyType: 'multipart',
      formData,
    }
  }
  else if (dataArgs.length > 0) {
    bodyResult = resolveBodyFromData(
      dataArgs,
      normalizedHeaders,
      source,
      warnings,
    )
  }

  const parts = createEmptyRequestParts()
  return {
    request: {
      ...parts,
      ...bodyResult,
      auth: resolvedAuth,
      description: '',
      folderId: null,
      headers: normalizedHeaders,
      method,
      name: deriveRequestName(method, parsedUrl.url, cmd.titleHint),
      query: normalizeEntries(queryEntries, source, warnings),
      url: parsedUrl.url,
    },
  }
}

export function parseCurlCommandList(
  input: string,
  source = 'cURL',
): { requests: HttpImportRequest[], warnings: HttpImportWarning[] } {
  if (Buffer.byteLength(input) > importFileLimit)
    throw new Error('spaces.http.import.runtimeWarnings.fileLimit')

  if (!input.trim())
    throw new Error('spaces.http.import.curlErrors.empty')

  const commands = tokenizeCurlInput(input)
  if (!commands.length)
    throw new Error('spaces.http.import.curlErrors.empty')

  const curlCommands = commands.filter(
    cmd => cmd.tokens.length > 0 && isCurlBinaryToken(cmd.tokens[0]!),
  )
  if (curlCommands.length === 0)
    throw new Error('spaces.http.import.curlErrors.notCurl')

  const warnings: HttpImportWarning[] = []
  const requests: HttpImportRequest[] = []
  let firstErrorKey: string | undefined

  if (commands.length !== curlCommands.length) {
    addWarning(warnings, source, 'Non-cURL statements in input were skipped')
  }

  for (const cmd of curlCommands) {
    if (requests.length >= importCountLimit)
      throw new Error('spaces.http.import.runtimeWarnings.fileLimit')

    const parsed = parseSingleCurlCommand(cmd, source, warnings)
    if (parsed.request) {
      requests.push(parsed.request)
    }
    else if (parsed.errorKey) {
      firstErrorKey ??= parsed.errorKey
      if (
        curlCommands.length > 1
        && parsed.errorKey !== 'spaces.http.import.curlErrors.unsupportedMethod'
      ) {
        addWarning(warnings, source, parsed.errorKey)
      }
    }
  }

  if (requests.length === 0) {
    throw new Error(firstErrorKey ?? 'spaces.http.import.curlErrors.missingUrl')
  }

  return { requests, warnings }
}

export function parseCurlText(
  input: string,
  source = 'cURL',
): HttpImportResult {
  const { requests, warnings } = parseCurlCommandList(input, source)
  const collection: HttpImportCollection = {
    folders: [],
    name: deriveCollectionName(requests),
    requests,
  }
  return {
    collections: [collection],
    environments: [],
    warnings,
  }
}

export function parseCurlFiles(files: HttpImportFile[]): HttpImportResult {
  const warnings: HttpImportWarning[] = []
  const collections: HttpImportCollection[] = []

  for (const file of files) {
    if (!isCurlFile(file))
      continue

    if (!looksLikeCurlCommand(file.content)) {
      if (file.content.trim())
        addWarning(warnings, file.name, 'Unsupported import file skipped')
      continue
    }

    try {
      const parsed = parseCurlText(file.content, file.name)
      collections.push(...parsed.collections)
      warnings.push(...parsed.warnings)
    }
    catch (error) {
      const message
        = error instanceof Error
          ? error.message
          : 'spaces.http.import.error'
      addWarning(warnings, file.name, message)
    }
  }

  return { collections, environments: [], warnings }
}
