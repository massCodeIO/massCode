export interface SseParser {
  feed: (chunk: string) => void
  end: () => void
}

/**
 * Creates a streaming Server-Sent Events parser that emits each complete event payload.
 */
export function createSseParser(onMessage: (payload: string) => void): SseParser {
  let lineBuffer = ''
  let dataLines: string[] = []

  const flushEvent = () => {
    if (dataLines.length > 0) {
      onMessage(dataLines.join('\n'))
      dataLines = []
    }
  }

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (line === '') {
      flushEvent()
      return
    }
    if (line.startsWith(':')) {
      return
    }
    if (line.startsWith('data:')) {
      const value = line.slice(5)
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value)
    }
  }

  return {
    feed(chunk: string) {
      if (!chunk) {
        return
      }
      lineBuffer += chunk
      let start = 0
      while (true) {
        const newlineIndex = lineBuffer.indexOf('\n', start)
        if (newlineIndex === -1) {
          lineBuffer = lineBuffer.slice(start)
          break
        }
        processLine(lineBuffer.slice(start, newlineIndex))
        start = newlineIndex + 1
      }
    },
    end() {
      if (lineBuffer.length > 0) {
        processLine(lineBuffer)
        lineBuffer = ''
      }
      flushEvent()
    },
  }
}

/**
 * Extracts complete event payloads from a Server-Sent Events (SSE) text stream.
 */
export function parseSseMessages(body: string): string[] {
  const messages: string[] = []
  const parser = createSseParser((payload) => {
    messages.push(payload)
  })
  parser.feed(body)
  parser.end()
  return messages
}
