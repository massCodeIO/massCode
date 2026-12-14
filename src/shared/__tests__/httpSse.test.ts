import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import {
  appendBoundedSseEvents,
  isSseContentType,
  SseStreamParser,
} from '../httpSse'

describe('isSseContentType', () => {
  it('matches text/event-stream with optional parameters and case insensitivity', () => {
    expect(isSseContentType('text/event-stream')).toBe(true)
    expect(isSseContentType('Text/Event-Stream; charset=utf-8')).toBe(true)
    expect(isSseContentType('application/json')).toBe(false)
    expect(isSseContentType('text/plain')).toBe(false)
    expect(isSseContentType(undefined)).toBe(false)
  })
})

describe('sseStreamParser', () => {
  it('parses standard events, multiline data, custom event types, id, retry, and comments', () => {
    let clock = 1000
    const parser = new SseStreamParser(() => ++clock)

    const events = parser.push(
      [
        ': heartbeat comment',
        'data: hello',
        'data: world',
        '',
        'event: token',
        'id: evt-1',
        'retry: 3000',
        'data:{"delta":"hi"}',
        '',
        'data',
        '',
        '',
      ].join('\n'),
    )

    expect(events).toEqual([
      {
        index: 1,
        time: 1001,
        event: 'message',
        data: 'hello\nworld',
        sizeBytes: 11,
      },
      {
        index: 2,
        time: 1002,
        event: 'token',
        data: '{"delta":"hi"}',
        id: 'evt-1',
        retry: 3000,
        sizeBytes: 14,
      },
      {
        index: 3,
        time: 1003,
        event: 'message',
        data: '',
        sizeBytes: 0,
      },
    ])
  })

  it('handles UTF-8 multi-byte sequences and CRLF split across chunks, plus leading BOM', () => {
    const parser = new SseStreamParser(() => 42)
    const raw = Buffer.from('\uFEFFdata: Привет 🚀\r\n\r\ndata: ок\r\r', 'utf8')

    const first = parser.push(raw.subarray(0, 12))
    const second = parser.push(raw.subarray(12, 23))
    const third = parser.push(raw.subarray(23))
    const tail = parser.finish()

    expect([...first, ...second, ...third, ...tail]).toEqual([
      {
        index: 1,
        time: 42,
        event: 'message',
        data: 'Привет 🚀',
        sizeBytes: Buffer.byteLength('Привет 🚀', 'utf8'),
      },
      {
        index: 2,
        time: 42,
        event: 'message',
        data: 'ок',
        sizeBytes: Buffer.byteLength('ок', 'utf8'),
      },
    ])
  })

  it('ignores invalid id containing NUL, non-numeric retry, empty dispatch, and trailing incomplete event', () => {
    const parser = new SseStreamParser(() => 1)

    const first = parser.push(
      'event: ignored\nid: bad\0id\nretry: abc\n\n'
      + 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n'
      + 'data: [DONE]\n\n'
      + 'data: incomplete',
    )
    const tail = parser.finish()

    expect(first).toHaveLength(2)
    expect(first[0]?.data).toBe('{"choices":[{"delta":{"content":"Hi"}}]}')
    expect(first[1]?.data).toBe('[DONE]')
    expect(tail).toEqual([])
  })

  it('caps stored events with appendBoundedSseEvents and counts dropped events', () => {
    const make = (index: number) => ({
      index,
      time: index,
      event: 'message',
      data: String(index),
      sizeBytes: 1,
    })
    const result = appendBoundedSseEvents([make(1), make(2)], [make(3), make(4)], 3)
    expect(result.dropped).toBe(1)
    expect(result.events.map(e => e.index)).toEqual([2, 3, 4])
  })
})
