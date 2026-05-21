import { describe, expect, it } from 'vitest'
import { appRouter } from '../trpc/root'

describe('appRouter shape', () => {
  it('exposes user and speech routers', () => {
    const defs = appRouter._def.procedures as Record<string, unknown>
    const names = Object.keys(defs)
    // tRPC v11 flattens nested routers to dotted names like 'user.me'
    const flat = names.length > 0 ? names : Object.keys(appRouter._def.record ?? {})
    expect(flat.length).toBeGreaterThan(0)
  })

  it('has expected nested keys', () => {
    const record = appRouter._def.record as Record<string, unknown>
    expect(record).toHaveProperty('user')
    expect(record).toHaveProperty('speech')
    expect(record).toHaveProperty('system')
  })
})
