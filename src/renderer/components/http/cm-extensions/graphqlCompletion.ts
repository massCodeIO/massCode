import type {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
} from '@codemirror/autocomplete'
import type {
  GraphQLDirective,
  GraphQLField,
  GraphQLInputObjectType,
  GraphQLNamedType,
  GraphQLSchema,
  GraphQLType,
} from 'graphql'
import {
  getNamedType,
  isCompositeType,
  isEnumType,
  isInputObjectType,
  isInputType,
  isInterfaceType,
  isObjectType,
  isUnionType,
} from 'graphql'

interface Token {
  kind: 'word' | 'punct' | 'var' | 'dir' | 'string' | 'number'
  value: string
  start: number
  end: number
}

type Scope =
  | {
    kind: 'top'
    pendingOp: 'query' | 'mutation' | 'subscription' | null
    pendingFragment: 'name' | 'on' | 'type' | null
    pendingFragmentType: string | null
    pendingDirective: string | null
  }
  | {
    kind: 'varDefs'
    afterColon: boolean
    parenDepth: number
  }
  | {
    kind: 'selection'
    type: GraphQLNamedType | null
    candidateField: string | null
    sawColon: boolean
    sawSpread: boolean
    sawSpreadOn: boolean
    hasSpread: boolean
    inlineFragmentType: string | null
    pendingDirective: string | null
  }
  | {
    kind: 'args'
    field: GraphQLField<unknown, unknown> | null
    expectValue: boolean
    currentArgName: string | null
    listDepth: number
  }
  | {
    kind: 'directiveArgs'
    directive: GraphQLDirective | null
    expectValue: boolean
    currentArgName: string | null
    listDepth: number
  }
  | {
    kind: 'inputObject'
    type: GraphQLInputObjectType | null
    expectValue: boolean
    currentFieldName: string | null
    listDepth: number
  }

const UNCLOSED_VAR_REGEX = /\{\{[^{}]*$/
const ROOT_KEYWORDS = ['query', 'mutation', 'subscription', 'fragment'] as const

function tokenizePrefix(source: string): {
  tokens: Token[]
  inCommentOrString: boolean
} {
  const tokens: Token[] = []
  let i = 0
  const len = source.length

  while (i < len) {
    const ch = source[i]
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') {
      if (ch === ',')
        tokens.push({ kind: 'punct', value: ',', start: i, end: i + 1 })
      i += 1
      continue
    }
    if (ch === '#') {
      while (i < len && source[i] !== '\n' && source[i] !== '\r')
        i += 1
      if (i >= len)
        return { tokens, inCommentOrString: true }
      continue
    }
    if (source.startsWith('"""', i)) {
      const start = i
      i += 3
      let closed = false
      while (i < len) {
        if (source.startsWith('\\"""', i)) {
          i += 4
          continue
        }
        if (source.startsWith('"""', i)) {
          i += 3
          closed = true
          break
        }
        i += 1
      }
      if (!closed)
        return { tokens, inCommentOrString: true }
      tokens.push({ kind: 'string', value: source.slice(start, i), start, end: i })
      continue
    }
    if (ch === '"') {
      const start = i
      i += 1
      let closed = false
      while (i < len) {
        if (source[i] === '\\') {
          if (i + 1 >= len) {
            i = len
            break
          }
          i += 2
          continue
        }
        if (source[i] === '"') {
          i += 1
          closed = true
          break
        }
        if (source[i] === '\n' || source[i] === '\r') {
          break
        }
        i += 1
      }
      if (!closed && i >= len)
        return { tokens, inCommentOrString: true }
      tokens.push({ kind: 'string', value: source.slice(start, i), start, end: i })
      continue
    }
    if (source.startsWith('...', i)) {
      tokens.push({ kind: 'punct', value: '...', start: i, end: i + 3 })
      i += 3
      continue
    }
    if (ch === '$') {
      const match = /^\$[A-Z_]\w*/i.exec(source.slice(i))
      if (match) {
        tokens.push({
          kind: 'var',
          value: match[0],
          start: i,
          end: i + match[0].length,
        })
        i += match[0].length
        continue
      }
      tokens.push({ kind: 'punct', value: '$', start: i, end: i + 1 })
      i += 1
      continue
    }
    if (ch === '@') {
      const match = /^@[A-Z_]\w*/i.exec(source.slice(i))
      if (match) {
        tokens.push({
          kind: 'dir',
          value: match[0],
          start: i,
          end: i + match[0].length,
        })
        i += match[0].length
        continue
      }
      tokens.push({ kind: 'dir', value: '@', start: i, end: i + 1 })
      i += 1
      continue
    }
    if (/[A-Z_]/i.test(ch)) {
      const match = /^[A-Z_]\w*/i.exec(source.slice(i))!
      tokens.push({
        kind: 'word',
        value: match[0],
        start: i,
        end: i + match[0].length,
      })
      i += match[0].length
      continue
    }
    if (/[-\d]/.test(ch)) {
      const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?/i.exec(
        source.slice(i),
      )
      if (match) {
        tokens.push({
          kind: 'number',
          value: match[0],
          start: i,
          end: i + match[0].length,
        })
        i += match[0].length
        continue
      }
    }
    tokens.push({ kind: 'punct', value: ch, start: i, end: i + 1 })
    i += 1
  }

  return { tokens, inCommentOrString: false }
}

function getFieldOnType(
  type: GraphQLNamedType | null,
  fieldName: string | null,
): GraphQLField<unknown, unknown> | null {
  if (!type || !fieldName)
    return null
  if (isObjectType(type) || isInterfaceType(type))
    return type.getFields()[fieldName] ?? null
  return null
}

function analyzeContext(tokens: Token[], schema: GraphQLSchema): Scope {
  const stack: Scope[] = [
    {
      kind: 'top',
      pendingOp: null,
      pendingFragment: null,
      pendingFragmentType: null,
      pendingDirective: null,
    },
  ]

  for (const token of tokens) {
    const top = stack[stack.length - 1]

    if (top.kind === 'top') {
      if (token.kind === 'word') {
        if (top.pendingFragment === 'name') {
          top.pendingFragment = 'on'
        }
        else if (top.pendingFragment === 'on' && token.value === 'on') {
          top.pendingFragment = 'type'
        }
        else if (top.pendingFragment === 'type') {
          top.pendingFragmentType = token.value
          top.pendingFragment = null
        }
        else if (
          token.value === 'query'
          || token.value === 'mutation'
          || token.value === 'subscription'
        ) {
          top.pendingOp = token.value
          top.pendingFragment = null
          top.pendingFragmentType = null
        }
        else if (token.value === 'fragment') {
          top.pendingFragment = 'name'
          top.pendingFragmentType = null
          top.pendingOp = null
        }
      }
      else if (token.kind === 'dir') {
        top.pendingDirective = token.value.slice(1)
      }
      else if (token.value === '(') {
        if (top.pendingDirective) {
          const directive = schema.getDirective(top.pendingDirective) ?? null
          top.pendingDirective = null
          stack.push({
            kind: 'directiveArgs',
            directive,
            expectValue: false,
            currentArgName: null,
            listDepth: 0,
          })
        }
        else {
          stack.push({ kind: 'varDefs', afterColon: false, parenDepth: 1 })
        }
      }
      else if (token.value === '{') {
        let rootType: GraphQLNamedType | null = null
        if (top.pendingFragmentType)
          rootType = schema.getType(top.pendingFragmentType) ?? null
        else if (top.pendingOp === 'mutation')
          rootType = schema.getMutationType() ?? null
        else if (top.pendingOp === 'subscription')
          rootType = schema.getSubscriptionType() ?? null
        else rootType = schema.getQueryType() ?? null

        top.pendingOp = null
        top.pendingFragment = null
        top.pendingFragmentType = null
        top.pendingDirective = null
        stack.push({
          kind: 'selection',
          type: rootType,
          candidateField: null,
          sawColon: false,
          sawSpread: false,
          sawSpreadOn: false,
          hasSpread: false,
          inlineFragmentType: null,
          pendingDirective: null,
        })
      }
      continue
    }

    if (top.kind === 'varDefs') {
      if (token.value === '(') {
        top.parenDepth += 1
      }
      else if (token.value === ')') {
        top.parenDepth -= 1
        if (top.parenDepth <= 0)
          stack.pop()
      }
      else if (token.value === ':') {
        top.afterColon = true
      }
      else if (
        token.kind === 'word'
        || token.kind === 'var'
        || token.value === '!'
        || token.value === ']'
        || token.value === ','
        || token.value === '='
      ) {
        top.afterColon = false
      }
      continue
    }

    if (top.kind === 'selection') {
      if (token.kind === 'word') {
        if (top.sawSpread && token.value === 'on') {
          top.sawSpread = false
          top.sawSpreadOn = true
          top.candidateField = null
        }
        else if (top.sawSpreadOn) {
          top.inlineFragmentType = token.value
          top.sawSpreadOn = false
          top.hasSpread = false
          top.candidateField = null
        }
        else {
          top.sawSpread = false
          top.hasSpread = false
          top.sawColon = false
          top.inlineFragmentType = null
          top.candidateField = token.value
          top.pendingDirective = null
        }
      }
      else if (token.kind === 'dir') {
        top.sawSpread = false
        top.pendingDirective = token.value.slice(1)
      }
      else if (token.value === ':') {
        top.sawColon = true
        top.candidateField = null
      }
      else if (token.value === '...') {
        top.sawSpread = true
        top.hasSpread = true
        top.sawSpreadOn = false
        top.inlineFragmentType = null
        top.candidateField = null
      }
      else if (token.value === '(') {
        if (top.pendingDirective) {
          const directive = schema.getDirective(top.pendingDirective) ?? null
          top.pendingDirective = null
          stack.push({
            kind: 'directiveArgs',
            directive,
            expectValue: false,
            currentArgName: null,
            listDepth: 0,
          })
        }
        else {
          const field = getFieldOnType(top.type, top.candidateField)
          stack.push({
            kind: 'args',
            field,
            expectValue: false,
            currentArgName: null,
            listDepth: 0,
          })
        }
      }
      else if (token.value === '{') {
        let nextType: GraphQLNamedType | null = null
        if (top.inlineFragmentType) {
          nextType = schema.getType(top.inlineFragmentType) ?? null
        }
        else if (top.hasSpread && !top.candidateField) {
          nextType = top.type
        }
        else {
          const field = getFieldOnType(top.type, top.candidateField)
          if (field) {
            const named = getNamedType(field.type)
            if (isCompositeType(named))
              nextType = named
          }
        }
        top.candidateField = null
        top.sawColon = false
        top.sawSpread = false
        top.sawSpreadOn = false
        top.hasSpread = false
        top.inlineFragmentType = null
        top.pendingDirective = null
        stack.push({
          kind: 'selection',
          type: nextType,
          candidateField: null,
          sawColon: false,
          sawSpread: false,
          sawSpreadOn: false,
          hasSpread: false,
          inlineFragmentType: null,
          pendingDirective: null,
        })
      }
      else if (token.value === '}') {
        stack.pop()
      }
      continue
    }

    if (top.kind === 'args' || top.kind === 'directiveArgs') {
      if (token.value === ')') {
        stack.pop()
      }
      else if (token.value === ':') {
        top.expectValue = true
      }
      else if (token.value === '[') {
        if (top.expectValue || top.listDepth > 0)
          top.listDepth += 1
      }
      else if (token.value === ']') {
        if (top.listDepth > 0)
          top.listDepth -= 1
        if (top.listDepth === 0) {
          top.expectValue = false
          top.currentArgName = null
        }
      }
      else if (token.value === '{') {
        if (top.expectValue) {
          const args = top.kind === 'args'
            ? top.field?.args
            : top.directive?.args
          const arg = args?.find(entry => entry.name === top.currentArgName)
          const named = arg ? getNamedType(arg.type) : null
          if (top.listDepth === 0) {
            top.expectValue = false
            top.currentArgName = null
          }
          stack.push({
            kind: 'inputObject',
            type: isInputObjectType(named) ? named : null,
            expectValue: false,
            currentFieldName: null,
            listDepth: 0,
          })
        }
      }
      else if (token.value === ',') {
        if (top.listDepth === 0) {
          top.expectValue = false
          top.currentArgName = null
        }
      }
      else if (!top.expectValue && token.kind === 'word') {
        top.currentArgName = token.value
      }
      else if (
        top.expectValue
        && top.listDepth === 0
        && (token.kind === 'word'
          || token.kind === 'string'
          || token.kind === 'number'
          || token.kind === 'var')
      ) {
        top.expectValue = false
        top.currentArgName = null
      }
      continue
    }

    if (top.kind === 'inputObject') {
      if (token.value === '}') {
        stack.pop()
      }
      else if (token.value === ':') {
        top.expectValue = true
      }
      else if (token.value === '[') {
        if (top.expectValue || top.listDepth > 0)
          top.listDepth += 1
      }
      else if (token.value === ']') {
        if (top.listDepth > 0)
          top.listDepth -= 1
        if (top.listDepth === 0) {
          top.expectValue = false
          top.currentFieldName = null
        }
      }
      else if (token.value === '{') {
        if (top.expectValue) {
          const field = top.type && top.currentFieldName
            ? top.type.getFields()[top.currentFieldName]
            : undefined
          const named = field ? getNamedType(field.type) : null
          if (top.listDepth === 0) {
            top.expectValue = false
            top.currentFieldName = null
          }
          stack.push({
            kind: 'inputObject',
            type: isInputObjectType(named) ? named : null,
            expectValue: false,
            currentFieldName: null,
            listDepth: 0,
          })
        }
      }
      else if (token.value === ',') {
        if (top.listDepth === 0) {
          top.expectValue = false
          top.currentFieldName = null
        }
      }
      else if (!top.expectValue && token.kind === 'word') {
        top.currentFieldName = token.value
      }
      else if (
        top.expectValue
        && top.listDepth === 0
        && (token.kind === 'word'
          || token.kind === 'string'
          || token.kind === 'number'
          || token.kind === 'var')
      ) {
        top.expectValue = false
        top.currentFieldName = null
      }
    }
  }

  return stack[stack.length - 1]
}

function valueOptionsForType(type: GraphQLType | null | undefined): Completion[] {
  if (!type)
    return []
  const named = getNamedType(type)
  if (isEnumType(named)) {
    return named.getValues().map(value => ({
      label: value.name,
      type: 'enum',
      detail: value.deprecationReason ? `${named.name} (deprecated)` : named.name,
      info: value.description ?? undefined,
    }))
  }
  if (named.name === 'Boolean') {
    return [
      { label: 'true', type: 'keyword', detail: 'Boolean' },
      { label: 'false', type: 'keyword', detail: 'Boolean' },
    ]
  }
  return []
}

function inputTypeCompletions(schema: GraphQLSchema): Completion[] {
  return Object.values(schema.getTypeMap())
    .filter(type => !type.name.startsWith('__') && isInputType(type))
    .map(type => ({
      label: type.name,
      type: 'type',
      detail: isEnumType(type)
        ? 'Enum'
        : isInputObjectType(type)
          ? 'Input'
          : 'Scalar',
      info: type.description ?? undefined,
    }))
}

function compositeTypeCompletions(
  schema: GraphQLSchema,
  parentType: GraphQLNamedType | null,
  includeUnions: boolean,
): Completion[] {
  if (parentType && (isUnionType(parentType) || isInterfaceType(parentType))) {
    return schema.getPossibleTypes(parentType).map(type => ({
      label: type.name,
      type: 'type',
      detail: 'Object',
      info: type.description ?? undefined,
    }))
  }

  return Object.values(schema.getTypeMap())
    .filter(
      type =>
        !type.name.startsWith('__')
        && (isObjectType(type)
          || isInterfaceType(type)
          || (includeUnions && isUnionType(type))),
    )
    .map(type => ({
      label: type.name,
      type: 'type',
      detail: isInterfaceType(type)
        ? 'Interface'
        : isUnionType(type)
          ? 'Union'
          : 'Object',
      info: type.description ?? undefined,
    }))
}

function directiveCompletions(schema: GraphQLSchema): Completion[] {
  return schema.getDirectives().map(directive => ({
    label: `@${directive.name}`,
    apply: `@${directive.name}`,
    type: 'keyword',
    detail: directive.locations.join(' | '),
    info: directive.description ?? undefined,
  }))
}

export function createGraphqlCompletionSource(
  getSchema: () => GraphQLSchema | null,
): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const schema = getSchema()
    if (!schema)
      return null

    const before = context.state.doc.sliceString(0, context.pos)
    if (UNCLOSED_VAR_REGEX.test(before))
      return null

    const { tokens, inCommentOrString } = tokenizePrefix(before)
    if (inCommentOrString)
      return null
    const lastToken = tokens[tokens.length - 1]
    const typingPrefix
      = lastToken
        && lastToken.end === context.pos
        && (lastToken.kind === 'word' || lastToken.kind === 'dir')
        ? lastToken
        : null

    if (typingPrefix?.kind === 'dir') {
      const options = directiveCompletions(schema)
      if (!options.length)
        return null
      return {
        from: typingPrefix.start,
        options,
        validFor: /^@[a-z_]\w*$/i,
      }
    }

    const precedingTokens = typingPrefix ? tokens.slice(0, -1) : tokens
    const scope = analyzeContext(precedingTokens, schema)
    const from = typingPrefix ? typingPrefix.start : context.pos

    let options: Completion[] = []

    if (scope.kind === 'top') {
      if (scope.pendingFragment === 'type') {
        options = compositeTypeCompletions(schema, null, true)
      }
      else if (scope.pendingFragment === 'on') {
        options = [{ label: 'on', type: 'keyword' }]
      }
      else if (!scope.pendingOp && !scope.pendingFragment) {
        options = ROOT_KEYWORDS.map(keyword => ({
          label: keyword,
          type: 'keyword',
        }))
      }
    }
    else if (scope.kind === 'varDefs') {
      if (scope.afterColon)
        options = inputTypeCompletions(schema)
    }
    else if (scope.kind === 'selection') {
      if (scope.sawSpreadOn) {
        options = compositeTypeCompletions(schema, scope.type, false)
      }
      else if (scope.sawSpread) {
        options = [{ label: 'on', apply: 'on ', type: 'keyword' }]
      }
      else if (scope.type) {
        if (isObjectType(scope.type) || isInterfaceType(scope.type)) {
          options = Object.values(scope.type.getFields()).map(field => ({
            label: field.name,
            type: 'property',
            detail: field.deprecationReason
              ? `${field.type.toString()} (deprecated)`
              : field.type.toString(),
            info: field.description ?? undefined,
          }))
        }
        if (isCompositeType(scope.type)) {
          options.push({
            label: '__typename',
            type: 'property',
            detail: 'String!',
          })
        }
        if (scope.type === schema.getQueryType()) {
          options.push(
            { label: '__schema', type: 'property', detail: '__Schema!' },
            { label: '__type', type: 'property', detail: '__Type' },
          )
        }
      }
    }
    else if (scope.kind === 'args' || scope.kind === 'directiveArgs') {
      const args = scope.kind === 'args'
        ? scope.field?.args
        : scope.directive?.args
      if (args) {
        if (scope.expectValue) {
          const arg = args.find(entry => entry.name === scope.currentArgName)
          options = valueOptionsForType(arg?.type)
        }
        else {
          options = args.map(arg => ({
            label: arg.name,
            apply: `${arg.name}: `,
            type: 'property',
            detail: arg.type.toString(),
            info: arg.description ?? undefined,
          }))
        }
      }
    }
    else if (scope.kind === 'inputObject' && scope.type) {
      const fields = Object.values(scope.type.getFields())
      if (scope.expectValue) {
        const field = scope.currentFieldName
          ? scope.type.getFields()[scope.currentFieldName]
          : undefined
        options = valueOptionsForType(field?.type)
      }
      else {
        options = fields.map(field => ({
          label: field.name,
          apply: `${field.name}: `,
          type: 'property',
          detail: field.deprecationReason
            ? `${field.type.toString()} (deprecated)`
            : field.type.toString(),
          info: field.description ?? undefined,
        }))
      }
    }

    if (!options.length)
      return null

    return {
      from,
      options,
      validFor: /^[a-z_]\w*$/i,
    }
  }
}
