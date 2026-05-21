import type { TranscriptSegment } from '@repo/shared'
import { describe, expect, it } from 'vitest'
import { segmentTextAtTime } from './playback-segment'

function ts(start: number, end: number, text: string): TranscriptSegment {
  return { start, end, text }
}

describe('segmentTextAtTime', () => {
  const segments = [ts(0, 2, 'Hello'), ts(2, 4, 'World'), ts(4, 6, 'Test')]

  it('空 segments 返回 null', () => {
    expect(segmentTextAtTime([], 1)).toBeNull()
  })

  it('播放第一语块时（在 end 前）显示空白', () => {
    expect(segmentTextAtTime(segments, 0)).toBeNull()
    expect(segmentTextAtTime(segments, 0.5)).toBeNull()
    expect(segmentTextAtTime(segments, 1.5)).toBeNull()
    expect(segmentTextAtTime(segments, 1.99)).toBeNull()
  })

  it('第一语块播放结束后显示第一语块', () => {
    expect(segmentTextAtTime(segments, 2)).toBe('Hello')
    expect(segmentTextAtTime(segments, 2.5)).toBe('Hello')
    expect(segmentTextAtTime(segments, 3.5)).toBe('Hello')
    expect(segmentTextAtTime(segments, 3.99)).toBe('Hello')
  })

  it('第二语块播放结束后显示第二语块', () => {
    expect(segmentTextAtTime(segments, 4)).toBe('World')
    expect(segmentTextAtTime(segments, 4.5)).toBe('World')
    expect(segmentTextAtTime(segments, 5.5)).toBe('World')
    expect(segmentTextAtTime(segments, 5.99)).toBe('World')
  })

  it('第三语块播放结束后显示第三语块', () => {
    expect(segmentTextAtTime(segments, 6)).toBe('Test')
    expect(segmentTextAtTime(segments, 7)).toBe('Test')
    expect(segmentTextAtTime(segments, 100)).toBe('Test')
  })

  it('负时间显示空白', () => {
    expect(segmentTextAtTime(segments, -1)).toBeNull()
  })

  it('语块文本有前后空白时被trim', () => {
    const segmentsWithWhitespace = [ts(0, 2, '  Hello  ')]
    expect(segmentTextAtTime(segmentsWithWhitespace, 2)).toBe('Hello')
  })

  it('空文本的语块返回null', () => {
    const segmentsWithEmptyText = [ts(0, 2, '   ')]
    expect(segmentTextAtTime(segmentsWithEmptyText, 2)).toBeNull()
  })
})
