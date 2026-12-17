export type CronFieldKey = 'minute' | 'hour' | 'dayOfMonth' | 'month' | 'dayOfWeek'

export type CronErrorCode
  = | 'invalidFieldCount'
    | 'invalidField'
    | 'invalidStep'
    | 'invalidRange'
    | 'outOfBounds'

export interface CronError {
  code: CronErrorCode
  field?: CronFieldKey
}

export interface ParsedCronField {
  key: CronFieldKey
  raw: string
  values: Set<number>
  isWildcard: boolean
}

export interface ParsedCron {
  expression: string
  normalized: string
  minute: ParsedCronField
  hour: ParsedCronField
  dayOfMonth: ParsedCronField
  month: ParsedCronField
  dayOfWeek: ParsedCronField
}

export type CronParseResult
  = | { ok: true, parsed: ParsedCron }
    | { ok: false, error: CronError }

export interface CronPreset {
  id:
    | 'everyMinute'
    | 'every15Minutes'
    | 'hourly'
    | 'dailyMidnight'
    | 'weekdays9am'
    | 'weeklyMonday'
    | 'monthlyFirst'
  expression: string
}

export const CRON_PRESETS: readonly CronPreset[] = [
  { id: 'everyMinute', expression: '* * * * *' },
  { id: 'every15Minutes', expression: '*/15 * * * *' },
  { id: 'hourly', expression: '0 * * * *' },
  { id: 'dailyMidnight', expression: '0 0 * * *' },
  { id: 'weekdays9am', expression: '0 9 * * 1-5' },
  { id: 'weeklyMonday', expression: '0 9 * * 1' },
  { id: 'monthlyFirst', expression: '0 0 1 * *' },
]

const MACROS: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
}

const MONTH_ALIASES: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
}

const DOW_ALIASES: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
}

const MONTH_NAMES = [
  '',
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface FieldSpec {
  key: CronFieldKey
  min: number
  max: number
  aliases?: Record<string, number>
  allowSevenAsZero?: boolean
}

const FIELD_SPECS: readonly FieldSpec[] = [
  { key: 'minute', min: 0, max: 59 },
  { key: 'hour', min: 0, max: 23 },
  { key: 'dayOfMonth', min: 1, max: 31 },
  { key: 'month', min: 1, max: 12, aliases: MONTH_ALIASES },
  { key: 'dayOfWeek', min: 0, max: 6, aliases: DOW_ALIASES, allowSevenAsZero: true },
]

function parseValue(token: string, spec: FieldSpec, allowSevenLiteral = true): number | CronError {
  const lower = token.toLowerCase()
  if (spec.aliases && lower in spec.aliases)
    return spec.aliases[lower]

  if (!/^\d+$/.test(token))
    return { code: 'invalidField', field: spec.key }

  const num = Number(token)
  if (spec.allowSevenAsZero && num === 7)
    return allowSevenLiteral ? 0 : 7

  if (num < spec.min || num > spec.max)
    return { code: 'outOfBounds', field: spec.key }

  return num
}

function isCronError(value: number | CronError): value is CronError {
  return typeof value !== 'number'
}

function parseField(raw: string, spec: FieldSpec): ParsedCronField | CronError {
  if (!raw)
    return { code: 'invalidField', field: spec.key }

  const values = new Set<number>()
  const parts = raw.split(',')

  for (const part of parts) {
    if (!part)
      return { code: 'invalidField', field: spec.key }

    const slashSegments = part.split('/')
    if (slashSegments.length > 2)
      return { code: 'invalidField', field: spec.key }

    const [rangePart, stepPart] = slashSegments
    let step = 1

    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart))
        return { code: 'invalidStep', field: spec.key }
      step = Number(stepPart)
      if (step < 1)
        return { code: 'invalidStep', field: spec.key }
    }

    if (rangePart === '*') {
      for (let v = spec.min; v <= spec.max; v += step)
        values.add(v)
      continue
    }

    if (rangePart.includes('-')) {
      const dashParts = rangePart.split('-')
      if (dashParts.length !== 2 || !dashParts[0] || !dashParts[1])
        return { code: 'invalidRange', field: spec.key }

      const start = parseValue(dashParts[0], spec, false)
      if (isCronError(start))
        return start
      const end = parseValue(dashParts[1], spec, false)
      if (isCronError(end))
        return end

      if (start > end)
        return { code: 'invalidRange', field: spec.key }

      for (let v = start; v <= end; v += step)
        values.add(spec.allowSevenAsZero && v === 7 ? 0 : v)
      continue
    }

    const single = parseValue(rangePart, spec)
    if (isCronError(single))
      return single

    if (stepPart !== undefined) {
      for (let v = single; v <= spec.max; v += step)
        values.add(v)
    }
    else {
      values.add(single)
    }
  }

  return {
    key: spec.key,
    raw,
    values,
    isWildcard: raw === '*',
  }
}

export function parseCronExpression(input: string): CronParseResult {
  const trimmed = input.trim()
  if (!trimmed)
    return { ok: false, error: { code: 'invalidFieldCount' } }

  const expanded = MACROS[trimmed.toLowerCase()] ?? trimmed
  const parts = expanded.split(/\s+/)
  if (parts.length !== 5)
    return { ok: false, error: { code: 'invalidFieldCount' } }

  const fields: Partial<Record<CronFieldKey, ParsedCronField>> = {}
  for (let i = 0; i < FIELD_SPECS.length; i++) {
    const parsed = parseField(parts[i], FIELD_SPECS[i])
    if ('code' in parsed)
      return { ok: false, error: parsed }
    fields[FIELD_SPECS[i].key] = parsed
  }

  return {
    ok: true,
    parsed: {
      expression: trimmed,
      normalized: parts.join(' '),
      minute: fields.minute!,
      hour: fields.hour!,
      dayOfMonth: fields.dayOfMonth!,
      month: fields.month!,
      dayOfWeek: fields.dayOfWeek!,
    },
  }
}

function formatNumberList(values: Set<number>, formatter?: (v: number) => string): string {
  const sorted = [...values].sort((a, b) => a - b)
  const format = formatter ?? (v => String(v))
  return sorted.map(format).join(', ')
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function detectStep(raw: string): number | null {
  const match = /^\*\/(\d+)$/.exec(raw)
  return match ? Number(match[1]) : null
}

function describeField(field: ParsedCronField): string {
  if (field.isWildcard) {
    switch (field.key) {
      case 'minute': return 'Every minute'
      case 'hour': return 'Every hour'
      case 'dayOfMonth': return 'Every day'
      case 'month': return 'Every month'
      case 'dayOfWeek': return 'Every weekday'
    }
  }

  const step = detectStep(field.raw)
  if (step !== null) {
    switch (field.key) {
      case 'minute': return `Every ${step} minutes`
      case 'hour': return `Every ${step} hours`
      case 'dayOfMonth': return `Every ${step} days`
      case 'month': return `Every ${step} months`
      case 'dayOfWeek': return `Every ${step} days of week`
    }
  }

  switch (field.key) {
    case 'minute':
      return `At minute ${formatNumberList(field.values)}`
    case 'hour':
      return `At hour ${formatNumberList(field.values, v => `${pad2(v)}:00`)}`
    case 'dayOfMonth':
      return `On day ${formatNumberList(field.values)} of the month`
    case 'month':
      return `In ${formatNumberList(field.values, v => MONTH_NAMES[v] ?? String(v))}`
    case 'dayOfWeek': {
      const sorted = [...field.values].sort((a, b) => a - b)
      if (sorted.length === 5 && sorted.join(',') === '1,2,3,4,5')
        return 'Monday through Friday'
      if (sorted.length === 2 && sorted.join(',') === '0,6')
        return 'Saturday and Sunday'
      return `On ${sorted.map(v => DOW_NAMES[v] ?? String(v)).join(', ')}`
    }
  }
}

export interface CronDescription {
  summary: string
  fields: Record<CronFieldKey, string>
}

export function describeCron(parsed: ParsedCron): CronDescription {
  const fields: Record<CronFieldKey, string> = {
    minute: describeField(parsed.minute),
    hour: describeField(parsed.hour),
    dayOfMonth: describeField(parsed.dayOfMonth),
    month: describeField(parsed.month),
    dayOfWeek: describeField(parsed.dayOfWeek),
  }

  const clauses: string[] = []
  const minVal = [...parsed.minute.values]
  const hourVal = [...parsed.hour.values]

  if (parsed.minute.isWildcard && parsed.hour.isWildcard) {
    clauses.push('Every minute')
  }
  else if (detectStep(parsed.minute.raw) !== null && parsed.hour.isWildcard) {
    clauses.push(`Every ${detectStep(parsed.minute.raw)} minutes`)
  }
  else if (parsed.minute.values.size === 1 && parsed.hour.isWildcard) {
    clauses.push(minVal[0] === 0 ? 'Every hour' : `At minute ${pad2(minVal[0])} past every hour`)
  }
  else if (parsed.minute.values.size === 1 && parsed.hour.values.size === 1) {
    clauses.push(`At ${pad2(hourVal[0])}:${pad2(minVal[0])}`)
  }
  else {
    const minPart = parsed.minute.isWildcard ? 'every minute' : fields.minute.toLowerCase()
    const hourPart = parsed.hour.isWildcard ? 'every hour' : fields.hour.toLowerCase()
    clauses.push(`${minPart.charAt(0).toUpperCase() + minPart.slice(1)}, ${hourPart}`)
  }

  if (!parsed.dayOfMonth.isWildcard && !parsed.dayOfWeek.isWildcard)
    clauses.push(`${fields.dayOfMonth.toLowerCase()} or ${fields.dayOfWeek}`)
  else if (!parsed.dayOfMonth.isWildcard)
    clauses.push(fields.dayOfMonth.toLowerCase())
  else if (!parsed.dayOfWeek.isWildcard)
    clauses.push(fields.dayOfWeek)

  if (!parsed.month.isWildcard)
    clauses.push(fields.month.toLowerCase())

  return {
    summary: clauses.join(', '),
    fields,
  }
}

export type CronTimezone = 'local' | 'utc'

function daysInMonth(year: number, month1Based: number, timezone: CronTimezone): number {
  if (timezone === 'utc')
    return new Date(Date.UTC(year, month1Based, 0)).getUTCDate()
  return new Date(year, month1Based, 0).getDate()
}

function matchesDay(parsed: ParsedCron, dom: number, dow: number): boolean {
  const domMatches = parsed.dayOfMonth.values.has(dom)
  const dowMatches = parsed.dayOfWeek.values.has(dow)

  if (!parsed.dayOfMonth.isWildcard && !parsed.dayOfWeek.isWildcard)
    return domMatches || dowMatches

  return domMatches && dowMatches
}

export function getNextCronRuns(
  parsed: ParsedCron,
  count: number,
  options: { fromDate?: Date, timezone?: CronTimezone } = {},
): Date[] {
  const timezone = options.timezone ?? 'local'
  const from = options.fromDate ?? new Date()
  const runs: Date[] = []

  // Start at the next whole minute after fromDate
  const startMs = Math.floor(from.getTime() / 60_000) * 60_000 + 60_000
  const maxMs = startMs + 5 * 366 * 24 * 60 * 60_000
  let cursor = new Date(startMs)

  while (runs.length < count && cursor.getTime() <= maxMs) {
    const year = timezone === 'utc' ? cursor.getUTCFullYear() : cursor.getFullYear()
    const month = (timezone === 'utc' ? cursor.getUTCMonth() : cursor.getMonth()) + 1
    const dom = timezone === 'utc' ? cursor.getUTCDate() : cursor.getDate()
    const dow = timezone === 'utc' ? cursor.getUTCDay() : cursor.getDay()
    const hour = timezone === 'utc' ? cursor.getUTCHours() : cursor.getHours()
    const minute = timezone === 'utc' ? cursor.getUTCMinutes() : cursor.getMinutes()

    if (!parsed.month.values.has(month)) {
      cursor = timezone === 'utc'
        ? new Date(Date.UTC(year, month, 1, 0, 0, 0, 0))
        : new Date(year, month, 1, 0, 0, 0, 0)
      continue
    }

    if (dom > daysInMonth(year, month, timezone) || !matchesDay(parsed, dom, dow)) {
      cursor = timezone === 'utc'
        ? new Date(Date.UTC(year, month - 1, dom + 1, 0, 0, 0, 0))
        : new Date(year, month - 1, dom + 1, 0, 0, 0, 0)
      continue
    }

    if (!parsed.hour.values.has(hour)) {
      cursor = timezone === 'utc'
        ? new Date(Date.UTC(year, month - 1, dom, hour + 1, 0, 0, 0))
        : new Date(year, month - 1, dom, hour + 1, 0, 0, 0)
      continue
    }

    if (!parsed.minute.values.has(minute)) {
      cursor = new Date(cursor.getTime() + 60_000)
      continue
    }

    runs.push(new Date(cursor.getTime()))
    cursor = new Date(cursor.getTime() + 60_000)
  }

  return runs
}
