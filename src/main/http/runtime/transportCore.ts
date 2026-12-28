import type { LookupFunction } from 'node:net'
import type { TLSSocket } from 'node:tls'
import type { Dispatcher } from 'undici'
import type { HttpTransport } from '../../../shared/httpTransport'
import { lookup as dnsLookup } from 'node:dns'
import { Agent, buildConnector, request } from 'undici'

export type RuntimeHttpTransport = HttpTransport & {
  blockMetadataHosts?: boolean
}

export const BLOCKED_METADATA_HOST_ERROR = 'BLOCKED_HOST'

const BLOCKED_METADATA_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
])

function parseIpv4(raw: string): number[] | null {
  const parts = raw.split('.')
  if (parts.length !== 4)
    return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part))
      return null
    const value = Number(part)
    if (value < 0 || value > 255)
      return null
    octets.push(value)
  }
  return octets
}

function isBlockedMetadataIpv4(octets: number[]): boolean {
  const [a, b, c, d] = octets
  return (
    (a === 169 && b === 254)
    || (a === 100 && b === 100 && c === 100 && d === 200)
  )
}

function expandIpv6(raw: string): number[] | null {
  const halves = raw.split('::')
  if (halves.length > 2)
    return null

  const parseSide = (side: string, allowIpv4Tail: boolean): number[] | null => {
    if (!side)
      return []
    const tokens = side.split(':')
    const groups: number[] = []
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]
      if (token.includes('.')) {
        if (!allowIpv4Tail || i !== tokens.length - 1)
          return null
        const ipv4 = parseIpv4(token)
        if (!ipv4)
          return null
        groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3])
      }
      else {
        if (!/^[0-9a-f]{1,4}$/.test(token))
          return null
        groups.push(Number.parseInt(token, 16))
      }
    }
    return groups
  }

  const left = parseSide(halves[0], halves.length === 1)
  if (!left)
    return null
  if (halves.length === 1)
    return left.length === 8 ? left : null

  const right = parseSide(halves[1], true)
  if (!right || left.length + right.length >= 8)
    return null
  const zeros = Array.from<number>({ length: 8 - left.length - right.length }).fill(0)
  return [...left, ...zeros, ...right]
}

function isAllZero(groups: number[], start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (groups[i] !== 0)
      return false
  }
  return true
}

export function isBlockedMetadataAddress(rawHostOrIp: string): boolean {
  const normalized = rawHostOrIp
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/%.*$/, '')
    .toLowerCase()
    .replace(/\.+$/, '')

  if (!normalized)
    return false
  if (BLOCKED_METADATA_HOSTNAMES.has(normalized))
    return true

  const ipv4 = parseIpv4(normalized)
  if (ipv4)
    return isBlockedMetadataIpv4(ipv4)

  if (!normalized.includes(':'))
    return false

  const groups = expandIpv6(normalized)
  if (!groups)
    return false

  // fe80::/10 link-local IPv6 range
  if ((groups[0] & 0xFFC0) === 0xFE80)
    return true

  // fd00:ec2::254/128 AWS EC2 IPv6 metadata endpoint
  if (
    groups[0] === 0xFD00
    && groups[1] === 0x0EC2
    && isAllZero(groups, 2, 7)
    && groups[7] === 0x0254
  ) {
    return true
  }

  // Embedded IPv4 in IPv4-mapped (::ffff:0:0/96), IPv4-compatible (::/96),
  // IPv4-translated / SIIT (::ffff:0:0:0/96), NAT64 well-known (64:ff9b::/96),
  // or NAT64 local-use (64:ff9b:1::/48)
  const isIpv4Mapped = isAllZero(groups, 0, 5) && groups[5] === 0xFFFF
  const isIpv4Compatible
    = isAllZero(groups, 0, 6) && (groups[6] !== 0 || groups[7] !== 0)
  const isIpv4Translated
    = isAllZero(groups, 0, 4) && groups[4] === 0xFFFF && groups[5] === 0
  const isNat64WellKnown
    = groups[0] === 0x0064 && groups[1] === 0xFF9B && isAllZero(groups, 2, 6)
  const isNat64LocalUse
    = groups[0] === 0x0064 && groups[1] === 0xFF9B && groups[2] === 0x0001

  if (
    isIpv4Mapped
    || isIpv4Compatible
    || isIpv4Translated
    || isNat64WellKnown
    || isNat64LocalUse
  ) {
    const embeddedIpv4 = [
      groups[6] >> 8,
      groups[6] & 0xFF,
      groups[7] >> 8,
      groups[7] & 0xFF,
    ]
    return isBlockedMetadataIpv4(embeddedIpv4)
  }

  // 6to4 (2002::/16) embeds the IPv4 address in groups[1] and groups[2]
  if (groups[0] === 0x2002) {
    const embeddedIpv4 = [
      groups[1] >> 8,
      groups[1] & 0xFF,
      groups[2] >> 8,
      groups[2] & 0xFF,
    ]
    return isBlockedMetadataIpv4(embeddedIpv4)
  }

  return false
}

export function isBlockedMetadataUrl(rawUrl: string): boolean {
  try {
    return isBlockedMetadataAddress(new URL(rawUrl).hostname)
  }
  catch {
    return true
  }
}

const guardedMetadataLookup: LookupFunction = (hostname, options, callback) => {
  const wantsAll = Boolean(options?.all)
  const rejectBlocked = () => {
    const error = new Error(BLOCKED_METADATA_HOST_ERROR)
    if (wantsAll) {
      callback(error, [])
    }
    else {
      callback(error, '', 4)
    }
  }

  if (isBlockedMetadataAddress(hostname)) {
    rejectBlocked()
    return
  }

  dnsLookup(hostname, options, (error, address, family) => {
    if (error) {
      callback(error, address as string, family as number)
      return
    }
    const list = Array.isArray(address)
      ? address.map(entry => entry.address)
      : [address]
    if (list.some(entry => isBlockedMetadataAddress(entry))) {
      rejectBlocked()
      return
    }
    callback(null, address as string, family as number)
  })
}

type AgentFactory = NonNullable<Agent.Options['factory']>

export function createHttpDispatcher(
  settings: RuntimeHttpTransport,
  factory?: AgentFactory,
): Dispatcher {
  const version = settings.protocolVersion ?? 'http1'
  const insecure = settings.skipCertificateVerification === true
  const options = {
    timeout: 0,
    rejectUnauthorized: !insecure,
    ...(settings.blockMetadataHosts === true
      ? { lookup: guardedMetadataLookup }
      : {}),
  }
  const connector
    = version === 'http2'
      ? buildConnector({ ...options, allowH2: true })
      : undefined
  return new Agent({
    ...(factory ? { factory } : {}),
    allowH2: version !== 'http1',
    connect: connector
      ? (target, callback) => {
          if (target.protocol !== 'https:') {
            callback(new Error('HTTP2_HTTPS_REQUIRED'), null)
            return
          }
          connector(target, (error, socket) => {
            if (error) {
              callback(error, null)
              return
            }
            if ((socket as TLSSocket).alpnProtocol !== 'h2') {
              socket.destroy()
              callback(new Error('HTTP2_NOT_NEGOTIATED'), null)
              return
            }
            callback(null, socket)
          })
        }
      : options,
  })
}

export type RequestOptions = NonNullable<Parameters<typeof request>[1]>

// Built-in redirects remain the compatibility path. Advanced settings need
// per-hop control; the caller has already materialized replayable body bytes.
export async function requestWithRedirects(
  url: string,
  options: RequestOptions,
  settings: RuntimeHttpTransport,
) {
  if (settings.blockMetadataHosts === true && isBlockedMetadataUrl(url))
    throw new Error(BLOCKED_METADATA_HOST_ERROR)

  const hasAwsHeader = Object.keys(
    (options.headers ?? {}) as Record<string, unknown>,
  ).some(key => key.toLowerCase().startsWith('x-amz-'))
  const custom
    = settings.blockMetadataHosts === true
      || settings.followOriginalHttpMethod !== undefined
      || settings.followAuthorizationHeader === true
      || settings.removeRefererHeaderOnRedirect === true
      || settings.protocolVersion === 'http2'
      || hasAwsHeader
  if (!custom) {
    const response = await request(url, options)
    if (
      (options.maxRedirections ?? 0) > 0
      && response.headers.location
      && [300, 301, 302, 303, 307, 308].includes(response.statusCode)
    ) {
      response.body.on('error', () => {})
      response.body.destroy()
      throw new Error('HTTP_REDIRECT_LIMIT')
    }
    return response
  }

  let target = url
  let method = options.method
  let body = options.body
  let headers = { ...options.headers } as Record<string, string>
  const maximum = options.maxRedirections ?? 0
  for (let hop = 0; ; hop++) {
    if (
      settings.protocolVersion === 'http2'
      && new URL(target).protocol !== 'https:'
    ) {
      throw new Error('HTTP2_HTTPS_REQUIRED')
    }
    const response = await request(target, {
      ...options,
      method,
      body,
      headers,
      maxRedirections: 0,
    })
    const location = response.headers.location
    if (
      !location
      || ![300, 301, 302, 303, 307, 308].includes(response.statusCode)
    ) {
      return response
    }
    if (maximum === 0)
      return response
    if (hop >= maximum) {
      response.body.on('error', () => {})
      response.body.destroy()
      throw new Error('HTTP_REDIRECT_LIMIT')
    }
    let next: URL
    try {
      next = new URL(Array.isArray(location) ? location[0] : location, target)
      if (!['http:', 'https:'].includes(next.protocol))
        throw new Error('HTTP_REDIRECT_PROTOCOL')
      if (
        settings.blockMetadataHosts === true
        && isBlockedMetadataUrl(next.toString())
      ) {
        throw new Error(BLOCKED_METADATA_HOST_ERROR)
      }
    }
    catch (error) {
      response.body.on('error', () => {})
      response.body.destroy()
      throw error
    }
    // Consume each intermediate response for keep-alive, cookies and console capture.
    await response.body.dump()
    const old = new URL(target)
    const rewrite
      = settings.followOriginalHttpMethod !== true
        && ((response.statusCode === 303 && method !== 'HEAD')
          || (settings.followOriginalHttpMethod === false
            && [301, 302].includes(response.statusCode)
            && method === 'POST'))
    headers = Object.fromEntries(
      Object.entries(headers).filter(([name]) => {
        const lower = name.toLowerCase()
        if (
          lower === 'host'
          || (rewrite
            && (lower.startsWith('content-') || lower === 'x-amz-content-sha256'))
        ) {
          return false
        }
        if (settings.removeRefererHeaderOnRedirect && lower === 'referer')
          return false
        if (old.origin !== next.origin) {
          if (lower === 'cookie' || lower === 'proxy-authorization')
            return false
          if (
            (lower === 'authorization'
              || lower === 'x-amz-security-token'
              || lower === 'x-amz-date'
              || lower === 'x-amz-content-sha256')
            && !settings.followAuthorizationHeader
          ) {
            return false
          }
        }
        return true
      }),
    )
    if (rewrite) {
      method = 'GET'
      body = undefined
    }
    target = next.toString()
  }
}
