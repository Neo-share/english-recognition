import { describe, expect, it } from 'vitest'
import {
  buildTranscriptSegmentsFromWhisperJson,
  buildTranscriptWordsFromWhisperJson,
} from '../whisper-alignment'

describe('buildTranscriptWordsFromWhisperJson', () => {
  it('interpolates words inside a segment when words[] missing', () => {
    const words = buildTranscriptWordsFromWhisperJson({
      text: 'Hi there',
      segments: [{ start: 0, end: 2, text: ' Hi there' }],
    })
    expect(words).toHaveLength(2)
    expect(words[0]?.word).toBe('Hi')
    expect(words[0]?.start).toBe(0)
    expect(words[0]?.end).toBe(1)
    expect(words[1]?.word).toBe('there')
    expect(words[1]?.end).toBe(2)
  })

  it('uses segment.words when present', () => {
    const words = buildTranscriptWordsFromWhisperJson({
      segments: [
        {
          start: 0,
          end: 1,
          words: [
            { word: ' One', start: 0.1, end: 0.2 },
            { word: ' two', start: 0.2, end: 0.9 },
          ],
        },
      ],
    })
    expect(words).toHaveLength(2)
    expect(words[0]?.word).toBe('One')
    expect(words[1]?.word).toBe('two')
  })
})

describe('buildTranscriptSegmentsFromWhisperJson', () => {
  it('maps segment text and times', () => {
    const segs = buildTranscriptSegmentsFromWhisperJson({
      segments: [
        { start: 0, end: 2, text: ' Hi there' },
        { start: 2, end: 5, text: ' Next' },
      ],
    })
    expect(segs).toHaveLength(2)
    expect(segs[0]?.text).toBe('Hi there')
    expect(segs[0]?.start).toBe(0)
    expect(segs[0]?.end).toBe(2)
    expect(segs[1]?.text).toBe('Next')
  })

  it('embeds segment.words when present', () => {
    const segs = buildTranscriptSegmentsFromWhisperJson({
      segments: [
        {
          start: 0,
          end: 1,
          text: ' One two',
          words: [
            { word: ' One', start: 0.1, end: 0.2 },
            { word: ' two', start: 0.2, end: 0.9 },
          ],
        },
      ],
    })
    expect(segs).toHaveLength(1)
    expect(segs[0]?.words).toHaveLength(2)
    expect(segs[0]?.words?.[0]?.word).toBe('One')
  })
})
