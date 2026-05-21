'use client'

import type { SavedPhoneticsSnapshot } from '@repo/shared'
import { useCallback, useState } from 'react'

export type PhoneticInitialState = {
  ipaGlobalVisible?: boolean
  ipaHiddenByWord?: Record<number, boolean>
}

/**
 * 试用页音标「显隐」状态（IPA 正文以 marks.phonetics 为准，不再单独维护 wordPhonetics）。
 */
export function usePhoneticState(initial?: PhoneticInitialState) {
  const [ipaGlobalVisible, setIpaGlobalVisible] = useState(initial?.ipaGlobalVisible !== false)
  const [ipaHiddenByWord, setIpaHiddenByWord] = useState<Record<number, boolean>>(
    () => initial?.ipaHiddenByWord ?? {},
  )

  const toggleIpaHiddenForWord = useCallback((wordIndex: number) => {
    setIpaHiddenByWord((prev) => ({
      ...prev,
      [wordIndex]: !(prev[wordIndex] === true),
    }))
  }, [])

  const hideAllIpa = useCallback(() => setIpaGlobalVisible(false), [])

  const showAllIpa = useCallback(() => {
    setIpaGlobalVisible(true)
    setIpaHiddenByWord({})
  }, [])

  /** 将服务端 {@link SavedPhoneticsSnapshot} 的显隐字段同步回本地（`wordPhonetics` 仅兼容旧快照，以 marks 为准） */
  const hydrateFromSnapshot = useCallback((snapshot: SavedPhoneticsSnapshot) => {
    const ih: Record<number, boolean> = {}
    for (const [k, v] of Object.entries(snapshot.ipaHiddenByWord)) {
      const i = Number.parseInt(k, 10)
      if (Number.isFinite(i) && v === true) ih[i] = true
    }
    setIpaGlobalVisible(snapshot.ipaGlobalVisible !== false)
    setIpaHiddenByWord(ih)
  }, [])

  return {
    ipaGlobalVisible,
    ipaHiddenByWord,
    toggleIpaHiddenForWord,
    hideAllIpa,
    showAllIpa,
    hydrateFromSnapshot,
  }
}
