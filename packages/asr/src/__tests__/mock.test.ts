import { describe, expect, it } from 'vitest'
import { MockAsrProvider } from '../providers/mock'

describe('MockAsrProvider', () => {
  it('returns a transcript and score for arbitrary audio', async () => {
    const provider = new MockAsrProvider()
    const result = await provider.transcribe({
      audio: Buffer.from('hello'),
      mimeType: 'audio/webm',
      language: 'en-US',
    })

    expect(result.transcript).toBeTruthy()
    expect(result.score).toBeDefined()
    expect(result.score?.accuracy).toBeGreaterThanOrEqual(0)
    expect(result.score?.accuracy).toBeLessThanOrEqual(100)
  })

  it('uses referenceText as transcript when provided', async () => {
    const provider = new MockAsrProvider()
    const reference = 'The quick brown fox jumps over the lazy dog.'
    const result = await provider.transcribe({
      audio: Buffer.from('x'),
      mimeType: 'audio/webm',
      language: 'en-US',
      referenceText: reference,
    })

    expect(result.transcript).toBe(reference)
    expect(result.transcriptWords?.length).toBeGreaterThan(0)
    expect(result.transcriptSegments?.length).toBeGreaterThan(0)
  })
})
