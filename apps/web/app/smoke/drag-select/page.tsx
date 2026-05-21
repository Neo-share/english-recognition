'use client'

import { useDragSelect } from '@/app/try/hooks/use-drag-select'
import { TranscriptArea } from '@/app/try/transcript-area'
import type { TranscriptMark, TranscriptWord } from '@repo/shared'
import { useRef } from 'react'

const WORDS: TranscriptWord[] = [
  { word: 'Hello', start: 0, end: 0.2 },
  { word: 'world', start: 0.2, end: 0.45 },
  { word: 'friend', start: 0.45, end: 0.7 },
  { word: 'test', start: 0.7, end: 0.95 },
]

const MARKS: TranscriptMark[] = []
const IPA_BY_WORD: Record<number, string> = {
  0: 'həˈloʊ',
  1: 'wɝːld',
  2: 'frend',
  3: 'test',
}

export default function DragSelectSmokePage() {
  const transcriptRef = useRef<HTMLDivElement>(null)
  const {
    manualDragPreview,
    pendingManualRange,
    handleTranscriptWordMouseDown,
    handleTranscriptContainerMouseDown,
    handleTranscriptContainerContextMenu,
    openUnmarkedWordMenu,
    handlePendingRangeContextMenu,
  } = useDragSelect({
    transcriptRef,
    marks: MARKS,
    manualMarkMode: true,
    addManualMarkRange: () => {
      // smoke 场景只验证拖选高亮，不落库标记
    },
    transcriptWordCount: WORDS.length,
  })

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-6">
      <h1 className="text-lg font-semibold">Drag Select Smoke</h1>
      <p data-testid="pending-range" className="text-sm text-muted-foreground">
        {pendingManualRange ? `${pendingManualRange.lo}-${pendingManualRange.hi}` : 'none'}
      </p>
      <p data-testid="drag-preview" className="text-sm text-muted-foreground">
        {manualDragPreview ? `${manualDragPreview.start}-${manualDragPreview.end}` : 'none'}
      </p>
      <TranscriptArea
        mode="edit"
        containerRef={transcriptRef}
        words={WORDS}
        marks={MARKS}
        markedIndices={[]}
        wordPhonetics={IPA_BY_WORD}
        ipaGlobalVisible={true}
        ipaHiddenByWord={{}}
        dragPreview={manualDragPreview}
        pendingRange={pendingManualRange}
        onWordMouseDown={handleTranscriptWordMouseDown}
        onContainerMouseDown={handleTranscriptContainerMouseDown}
        onUnmarkedWordContextMenu={openUnmarkedWordMenu}
        onPendingRangeContextMenu={handlePendingRangeContextMenu}
        onContainerContextMenu={handleTranscriptContainerContextMenu}
      />
    </main>
  )
}
