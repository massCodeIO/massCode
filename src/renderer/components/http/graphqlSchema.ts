import type {
  GraphQLInputType,
  GraphQLNamedType,
  GraphQLSchema,
} from 'graphql'
import {
  astFromValue,
  getNamedType,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  isScalarType,
  isUnionType,
  print,
} from 'graphql'

export type SchemaTypeKind =
  | 'Object'
  | 'Input'
  | 'Enum'
  | 'Interface'
  | 'Union'
  | 'Scalar'

export interface SchemaTypeSummary {
  name: string
  kind: SchemaTypeKind
  description: string | null
  fieldCount?: number
}

export interface SchemaFieldArgView {
  name: string
  typeName: string
  typeText: string
  defaultValue: string | null
  description: string | null
}

export interface SchemaFieldView {
  name: string
  typeName: string
  typeText: string
  defaultValue: string | null
  description: string | null
  deprecationReason: string | null
  args: SchemaFieldArgView[]
}

export interface SchemaEnumValueView {
  name: string
  description: string | null
  deprecationReason: string | null
}

export interface SchemaTypeDetail {
  name: string
  kind: SchemaTypeKind
  description: string | null
  fields?: SchemaFieldView[]
  enumValues?: SchemaEnumValueView[]
  possibleTypes?: string[]
  interfaces?: string[]
  specifiedByURL?: string | null
}

export interface SchemaSearchResult {
  type: SchemaTypeSummary
  matchingFields: string[]
}

interface IndexedMember {
  name: string
  lowerName: string
  lowerDesc: string
}

interface IndexedSchemaType {
  summary: SchemaTypeSummary
  lowerName: string
  lowerDesc: string
  members: IndexedMember[]
}

const schemaSearchIndex = new WeakMap<GraphQLSchema, IndexedSchemaType[]>()

function formatDefaultValue(
  value: unknown,
  type: GraphQLInputType,
): string | null {
  if (value === undefined)
    return null
  try {
    const ast = astFromValue(value, type)
    if (ast)
      return print(ast)
  }
  catch {
    /* Fall back to JSON representation when AST conversion fails. */
  }
  try {
    return JSON.stringify(value)
  }
  catch {
    return String(value)
  }
}

export function getSchemaTypeKind(type: GraphQLNamedType): SchemaTypeKind {
  if (isObjectType(type))
    return 'Object'
  if (isInputObjectType(type))
    return 'Input'
  if (isEnumType(type))
    return 'Enum'
  if (isInterfaceType(type))
    return 'Interface'
  if (isUnionType(type))
    return 'Union'
  return 'Scalar'
}

function summarizeType(type: GraphQLNamedType): SchemaTypeSummary {
  const fieldCount
    = isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)
      ? Object.keys(type.getFields()).length
      : undefined
  return {
    name: type.name,
    kind: getSchemaTypeKind(type),
    description: type.description ?? null,
    fieldCount,
  }
}

function getIndexedSchemaTypes(schema: GraphQLSchema): IndexedSchemaType[] {
  const cached = schemaSearchIndex.get(schema)
  if (cached)
    return cached

  const indexed = Object.values(schema.getTypeMap())
    .filter(type => !type.name.startsWith('__'))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((type): IndexedSchemaType => {
      const members: IndexedMember[] = []
      if (isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)) {
        for (const field of Object.values(type.getFields())) {
          members.push({
            name: field.name,
            lowerName: field.name.toLowerCase(),
            lowerDesc: field.description?.toLowerCase() ?? '',
          })
        }
      }
      else if (isEnumType(type)) {
        for (const value of type.getValues()) {
          members.push({
            name: value.name,
            lowerName: value.name.toLowerCase(),
            lowerDesc: value.description?.toLowerCase() ?? '',
          })
        }
      }

      return {
        summary: summarizeType(type),
        lowerName: type.name.toLowerCase(),
        lowerDesc: type.description?.toLowerCase() ?? '',
        members,
      }
    })

  schemaSearchIndex.set(schema, indexed)
  return indexed
}

export function getRootOperationTypes(
  schema: GraphQLSchema,
): { role: 'Query' | 'Mutation' | 'Subscription', summary: SchemaTypeSummary }[] {
  const roots: {
    role: 'Query' | 'Mutation' | 'Subscription'
    type: GraphQLNamedType | null | undefined
  }[] = [
    { role: 'Query', type: schema.getQueryType() },
    { role: 'Mutation', type: schema.getMutationType() },
    { role: 'Subscription', type: schema.getSubscriptionType() },
  ]
  return roots.flatMap(({ role, type }) =>
    type ? [{ role, summary: summarizeType(type) }] : [],
  )
}

export function getUserSchemaTypes(schema: GraphQLSchema): SchemaTypeSummary[] {
  return getIndexedSchemaTypes(schema).map(item => item.summary)
}

export function searchSchemaTypes(
  schema: GraphQLSchema,
  query: string,
): SchemaSearchResult[] {
  const indexed = getIndexedSchemaTypes(schema)
  const normalized = query.trim().toLowerCase()

  if (!normalized) {
    return indexed.map(item => ({
      type: item.summary,
      matchingFields: [],
    }))
  }

  const results: SchemaSearchResult[] = []
  for (const item of indexed) {
    const nameMatch = item.lowerName.includes(normalized)
    const descMatch = item.lowerDesc.includes(normalized)
    const matchingFields = item.members
      .filter(
        member =>
          member.lowerName.includes(normalized)
          || member.lowerDesc.includes(normalized),
      )
      .map(member => member.name)

    if (nameMatch || descMatch || matchingFields.length > 0)
      results.push({ type: item.summary, matchingFields })
  }
  return results
}

export function getSchemaTypeDetail(
  schema: GraphQLSchema,
  typeName: string,
): SchemaTypeDetail | null {
  const type = schema.getType(typeName)
  if (!type)
    return null

  const base: SchemaTypeDetail = {
    name: type.name,
    kind: getSchemaTypeKind(type),
    description: type.description ?? null,
  }

  if (isObjectType(type) || isInterfaceType(type)) {
    base.fields = Object.values(type.getFields()).map(field => ({
      name: field.name,
      typeName: getNamedType(field.type).name,
      typeText: field.type.toString(),
      defaultValue: null,
      description: field.description ?? null,
      deprecationReason: field.deprecationReason ?? null,
      args: field.args.map(arg => ({
        name: arg.name,
        typeName: getNamedType(arg.type).name,
        typeText: arg.type.toString(),
        defaultValue: formatDefaultValue(arg.defaultValue, arg.type),
        description: arg.description ?? null,
      })),
    }))
    if (isObjectType(type)) {
      const interfaces = type.getInterfaces().map(item => item.name)
      if (interfaces.length)
        base.interfaces = interfaces
    }
    if (isInterfaceType(type)) {
      base.possibleTypes = schema.getPossibleTypes(type).map(item => item.name)
    }
  }
  else if (isInputObjectType(type)) {
    base.fields = Object.values(type.getFields()).map(field => ({
      name: field.name,
      typeName: getNamedType(field.type).name,
      typeText: field.type.toString(),
      defaultValue: formatDefaultValue(field.defaultValue, field.type),
      description: field.description ?? null,
      deprecationReason: field.deprecationReason ?? null,
      args: [],
    }))
  }
  else if (isEnumType(type)) {
    base.enumValues = type.getValues().map(value => ({
      name: value.name,
      description: value.description ?? null,
      deprecationReason: value.deprecationReason ?? null,
    }))
  }
  else if (isUnionType(type)) {
    base.possibleTypes = schema.getPossibleTypes(type).map(item => item.name)
  }
  else if (isScalarType(type)) {
    base.specifiedByURL = type.specifiedByURL ?? null
  }

  return base
}
