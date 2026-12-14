export const HTTP_SSE_MAX_EVENTS = 5000

export interface HttpSseEvent {
  index: number
  time: number
  event: string
  data: string
  id?: string
  retry?: number
  sizeBytes: number
}

export interface HttpSseResult {
  events: HttpSseEvent[]
  totalEvents: number
  droppedEvents: number
  stopped?: boolean
}

export interface HttpSseStreamStart {
  type: 'start'
  streamId: string
  status: number
  headers: { key: string, value: string }[]
}

export interface HttpSseStreamEvents {
  type: 'events'
  streamId: string
  events: HttpSseEvent[]
  sizeBytes: number
  durationMs: number
  totalEvents: number
  droppedEvents: number
}

export type HttpSseStreamUpdate = HttpSseStreamStart | HttpSseStreamEvents

const utf8Encoder = new TextEncoder()

export function isSseContentType(contentType: string | undefined): boolean {
  if (!contentType)
    return false
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'text/event-stream'
}

export function appendBoundedSseEvents(
  target: HttpSseEvent[],
  incoming: readonly HttpSseEvent[],
  maxEvents = HTTP_SSE_MAX_EVENTS,
): { events: HttpSseEvent[], dropped: number } {
  if (!incoming.length)
    return { events: target, dropped: 0 }

  const combined = target.concat(incoming)
  if (combined.length <= maxEvents)
    return { events: combined, dropped: 0 }

  const dropped = combined.length - maxEvents
  return {
    events: combined.slice(dropped),
    dropped,
  }
}

export class SseStreamParser {
  private readonly decoder = new TextDecoder('utf-8', { fatal: false })
  private readonly now: () => number
  private isFirstText = true
  private pendingCr = false
  private lineBuffer = ''
  private eventType = ''
  private dataBuffer = ''
  private hasData = false
  private currentId: string | undefined
  private currentRetry: number | undefined
  private eventIndex = 0

  constructor(now: () => number = () => Date.now()) {
    this.now = now
  }

  push(chunk: Uint8Array | string): HttpSseEvent[] {
    const text
      = typeof chunk === 'string'
        ? chunk
        : this.decoder.decode(chunk, { stream: true })
    return this.processText(text)
  }

  finish(): HttpSseEvent[] {
    const tail = this.decoder.decode()
    if (!tail)
      return []
    return this.processText(tail)
  }

  private processText(input: string): HttpSseEvent[] {
    if (!input)
      return []

    let text = input
    if (this.isFirstText) {
      this.isFirstText = false
      if (text.startsWith('\uFEFF'))
        text = text.slice(1)
    }

    const dispatched: HttpSseEvent[] = []
    let start = 0
    let index = 0

    if (this.pendingCr) {
      this.pendingCr = false
      if (text.charCodeAt(0) === 10) {
        start = 1
        index = 1
      }
    }

    while (index < text.length) {
      const code = text.charCodeAt(index)
      if (code === 13 || code === 10) {
        this.lineBuffer += text.slice(start, index)
        const event = this.processLine(this.lineBuffer)
        if (event)
          dispatched.push(event)
        this.lineBuffer = ''

        if (code === 13) {
          if (index + 1 < text.length) {
            if (text.charCodeAt(index + 1) === 10)
              index += 1
          }
          else {
            this.pendingCr = true
          }
        }
        index += 1
        start = index
        continue
      }
      index += 1
    }

    if (start < text.length)
      this.lineBuffer += text.slice(start)

    return dispatched
  }

  private processLine(line: string): HttpSseEvent | null {
    if (line === '') {
      return this.dispatchEvent()
    }

    if (line.startsWith(':'))
      return null

    const colon = line.indexOf(':')
    let field: string
    let value: string
    if (colon === -1) {
      field = line
      value = ''
    }
    else {
      field = line.slice(0, colon)
      value = line.slice(colon + 1)
      if (value.startsWith(' '))
        value = value.slice(1)
    }

    switch (field) {
      case 'event':
        this.eventType = value
        break
      case 'data':
        this.dataBuffer += `${value}\n`
        this.hasData = true
        break
      case 'id':
        if (!value.includes('\0'))
          this.currentId = value
        break
      case 'retry':
        if (/^\d+$/.test(value)) {
          const parsed = Number(value)
          if (Number.isSafeInteger(parsed))
            this.currentRetry = parsed
        }
        break
    }

    return null
  }

  private dispatchEvent(): HttpSseEvent | null {
    const hasData = this.hasData
    const eventName = this.eventType || 'message'
    const rawData = this.dataBuffer
    const id = this.currentId
    const retry = this.currentRetry

    this.eventType = ''
    this.dataBuffer = ''
    this.hasData = false
    this.currentId = undefined
    this.currentRetry = undefined

    if (!hasData)
      return null

    const data = rawData.endsWith('\n') ? rawData.slice(0, -1) : rawData
    this.eventIndex += 1

    return {
      index: this.eventIndex,
      time: this.now(),
      event: eventName,
      data,
      ...(id !== undefined ? { id } : {}),
      ...(retry !== undefined ? { retry } : {}),
      sizeBytes: utf8Encoder.encode(data).byteLength,
    }
  }
}
