import type { TranscriptMark, TranscriptWord } from '@repo/shared'
import { aggregatePhoneticsByWordIndexFromMarks } from '@repo/shared'
import { describe, expect, it } from 'vitest'
import { mergeLegacyWordPhoneticsMapIfMissingIntoMarks } from './phonetics-marks-merge'

function tw(word: string, start: number, end: number): TranscriptWord {
  return { word, start, end }
}

type BaseMarkInput = Partial<Omit<TranscriptMark, 'id'>> &
  Pick<TranscriptMark, 'wordIndices' | 'source' | 'startSec' | 'endSec'> & { id?: string }

function baseMark(partial: BaseMarkInput): TranscriptMark {
  const now = partial.updatedAt ?? partial.createdAt ?? 1_700_000_000_000
  return {
    id: partial.id ?? 'm-test',
    wordIndices: partial.wordIndices,
    source: partial.source,
    startSec: partial.startSec,
    endSec: partial.endSec,
    annotation: partial.annotation ?? null,
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
    phonetics: partial.phonetics,
    metadata: partial.metadata,
    timeWindow: partial.timeWindow,
  }
}

describe('mergeLegacyWordPhoneticsMapIfMissingIntoMarks', () => {
  const words = [tw('hello', 0, 0.4), tw('world', 0.4, 0.9), tw('test', 0.9, 1.2)]

  it('空 marks 时按词新建仅音标 manual_range 标记', () => {
    const out = mergeLegacyWordPhoneticsMapIfMissingIntoMarks([], { 1: '/wɜːld/' }, words)
    expect(out).toHaveLength(1)
    expect(out[0]?.wordIndices).toEqual([1])
    expect(out[0]?.phonetics).toEqual({ '1': '/wɜːld/' })
    expect(out[0]?.metadata).toMatchObject({ phoneticBundle: true })
    expect(aggregatePhoneticsByWordIndexFromMarks(out)[1]).toBe('/wɜːld/')
  })

  it('marks 已含该词 IPA 时不覆盖 legacy 映射', () => {
    const marks: TranscriptMark[] = [
      baseMark({
        id: 'a',
        wordIndices: [0],
        source: 'manual_range',
        startSec: 0,
        endSec: 0.4,
        phonetics: { '0': '/həˈloʊ/' },
        updatedAt: 100,
      }),
    ]
    const out = mergeLegacyWordPhoneticsMapIfMissingIntoMarks(marks, { '0': '/legacy/' }, words)
    expect(aggregatePhoneticsByWordIndexFromMarks(out)[0]).toBe('/həˈloʊ/')
    expect(out).toHaveLength(1)
  })

  it('多词标记已覆盖该词但尚无音标时合并进该条 phonetics', () => {
    const marks: TranscriptMark[] = [
      baseMark({
        id: 'range',
        wordIndices: [0, 1],
        source: 'manual_range',
        startSec: 0,
        endSec: 0.9,
        updatedAt: 50,
      }),
    ]
    const out = mergeLegacyWordPhoneticsMapIfMissingIntoMarks(marks, { '0': '/h/' }, words)
    expect(out).toHaveLength(1)
    expect(out[0]?.id).toBe('range')
    expect(out[0]?.phonetics?.['0']).toBe('/h/')
    expect(out[0]?.metadata).toMatchObject({ phoneticBundle: true })
  })

  it('忽略越界下标、空串与非数字键', () => {
    const out = mergeLegacyWordPhoneticsMapIfMissingIntoMarks(
      [],
      { '-1': '/x/', '99': '/y/', '1': '  ', x: '/z/' } as Record<string, string>,
      words,
    )
    expect(out).toHaveLength(0)
  })

  it('字符串键与数字键均可解析', () => {
    const out = mergeLegacyWordPhoneticsMapIfMissingIntoMarks(
      [],
      { '2': '/t/' } as Record<string, string>,
      words,
    )
    expect(aggregatePhoneticsByWordIndexFromMarks(out)[2]).toBe('/t/')
  })
})
