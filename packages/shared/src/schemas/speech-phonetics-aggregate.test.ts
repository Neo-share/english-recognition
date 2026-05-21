import { describe, expect, it } from 'vitest'
import type { TranscriptMark } from './speech'
import { aggregatePhoneticsByWordIndexFromMarks } from './speech'

function mark(
  id: string,
  wordIndices: number[],
  phonetics: Record<string, string> | undefined,
  updatedAt: number,
): TranscriptMark {
  return {
    id,
    wordIndices,
    source: 'manual_range',
    startSec: 0,
    endSec: 1,
    annotation: null,
    createdAt: updatedAt,
    updatedAt,
    phonetics,
  }
}

describe('aggregatePhoneticsByWordIndexFromMarks', () => {
  it('同一词多条标记时保留 updatedAt 较大者的 IPA', () => {
    const marks: TranscriptMark[] = [
      mark('a', [0], { '0': '/old/' }, 10),
      mark('b', [0, 1], { '0': '/new/', '1': '/b/' }, 20),
    ]
    const agg = aggregatePhoneticsByWordIndexFromMarks(marks)
    expect(agg[0]).toBe('/new/')
    expect(agg[1]).toBe('/b/')
  })

  it('无 phonetics 字段时不产出键', () => {
    const marks: TranscriptMark[] = [
      {
        id: 'x',
        wordIndices: [0],
        source: 'manual_range',
        startSec: 0,
        endSec: 0.5,
        annotation: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ]
    expect(aggregatePhoneticsByWordIndexFromMarks(marks)).toEqual({})
  })
})
