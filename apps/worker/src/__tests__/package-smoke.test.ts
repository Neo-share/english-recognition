import { QUEUE_NAMES } from '@repo/shared'
import { describe, expect, it } from 'vitest'

/** Worker 进程单测尚未覆盖队列消费逻辑时，至少保证包可解析且与 shared 常量一致 */
describe('worker package smoke', () => {
  it('转写队列名与 shared 约定一致', () => {
    expect(QUEUE_NAMES.transcribe).toBe('transcribe')
  })
})
