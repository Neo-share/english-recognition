import type { TranscriptMark } from '@repo/shared'
import { describe, expect, it } from 'vitest'
import {
  phoneticsSnapshotFromMarksAndDisplay,
  phoneticsStateToSnapshot,
} from './guest-save-helpers'

function markWithPhonetics(
  wordIndices: number[],
  phonetics: Record<string, string>,
  updatedAt: number,
): TranscriptMark {
  return {
    id: 'm1',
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

describe('phoneticsStateToSnapshot', () => {
  it('将 number 键转为 string 键并去掉空白 IPA', () => {
    const s = phoneticsStateToSnapshot({
      wordPhonetics: { 0: '  /a/  ', 1: '' },
      ipaGlobalVisible: true,
      ipaHiddenByWord: { 0: true },
    })
    expect(s.wordPhonetics).toEqual({ '0': '/a/' })
    expect(s.ipaHiddenByWord).toEqual({ '0': true })
    expect(s.ipaGlobalVisible).toBe(true)
  })
})

describe('phoneticsSnapshotFromMarksAndDisplay', () => {
  it('从 marks 聚合 wordPhonetics，同词取 updatedAt 更大者', () => {
    const marks: TranscriptMark[] = [
      markWithPhonetics([0], { '0': '/old/' }, 10),
      markWithPhonetics([0, 1], { '0': '/new/', '1': '/b/' }, 20),
    ]
    const s = phoneticsSnapshotFromMarksAndDisplay(marks, false, { 1: true })
    expect(s.wordPhonetics['0']).toBe('/new/')
    expect(s.wordPhonetics['1']).toBe('/b/')
    expect(s.ipaGlobalVisible).toBe(false)
    expect(s.ipaHiddenByWord).toEqual({ '1': true })
  })

  it('无音标标记时 wordPhonetics 为空对象', () => {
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
    const s = phoneticsSnapshotFromMarksAndDisplay(marks, true, {})
    expect(s.wordPhonetics).toEqual({})
  })
})
