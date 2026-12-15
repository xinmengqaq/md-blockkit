import { useCallback, useEffect, useRef, useState } from 'react'

import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { serializeBlocksToMarkdown } from '@/markdown/serializeMarkdown'
import {
  coalesceHistory,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryCommitOptions,
} from '@/model/history'
import type { EditorBlock } from '@/model/types'

const HISTORY_COALESCE_MS = 800

export const useDocumentSession = (
  value: string,
  onChange: (value: string) => void,
  disabled = false,
) => {
  const [blocks, setBlocks] = useState(() => parseMarkdownToBlocks(value))
  const blocksRef = useRef(blocks)
  const historyRef = useRef(createHistory(blocks))
  const focusedRef = useRef(false)
  const pendingExternalValueRef = useRef<string | null>(null)
  const onChangeRef = useRef(onChange)
  const afterEmitRef = useRef<(next: EditorBlock[]) => void>(() => {})
  const disabledRef = useRef(disabled)
  const historyGroupRef = useRef<{ key: string; at: number } | null>(null)

  onChangeRef.current = onChange
  disabledRef.current = disabled

  const applyExternalValue = useCallback((nextValue: string) => {
    const parsed = parseMarkdownToBlocks(nextValue)
    blocksRef.current = parsed
    historyRef.current = createHistory(parsed)
    historyGroupRef.current = null
    setBlocks(parsed)
    pendingExternalValueRef.current = null
    return parsed
  }, [])

  const emit = useCallback((next: EditorBlock[]) => {
    blocksRef.current = next
    setBlocks(next)
    onChangeRef.current(serializeBlocksToMarkdown(next))
    afterEmitRef.current(next)
  }, [])

  const breakHistoryGroup = useCallback(() => {
    historyGroupRef.current = null
  }, [])

  const revertHistoryGroup = useCallback(
    (key: string) => {
      if (disabledRef.current) return
      const group = historyGroupRef.current
      if (!group || group.key !== key) return
      const history = historyRef.current
      const previous = history.past.at(-1)
      if (!previous) return
      historyRef.current = {
        past: history.past.slice(0, -1),
        present: previous,
        future: [],
      }
      historyGroupRef.current = null
      emit(previous)
    },
    [emit],
  )

  const commit = useCallback(
    (next: EditorBlock[], options?: HistoryCommitOptions) => {
      if (disabledRef.current) return
      const now = Date.now()
      const group = historyGroupRef.current
      const canCoalesce =
        options?.historyKey !== undefined &&
        group?.key === options.historyKey &&
        now - group.at < HISTORY_COALESCE_MS
      historyRef.current = canCoalesce
        ? coalesceHistory(historyRef.current, next)
        : pushHistory(historyRef.current, next)
      historyGroupRef.current =
        options?.historyKey === undefined
          ? null
          : { key: options.historyKey, at: now }
      emit(next)
    },
    [emit],
  )

  const applyHistory = useCallback(
    (direction: 'undo' | 'redo') => {
      if (disabledRef.current) return
      historyGroupRef.current = null
      const current = historyRef.current
      const next =
        direction === 'undo' ? undoHistory(current) : redoHistory(current)
      if (next === current) return
      historyRef.current = next
      emit(next.present)
    },
    [emit],
  )

  return {
    blocks,
    setBlocks,
    blocksRef,
    focusedRef,
    pendingExternalValueRef,
    applyExternalValue,
    emit,
    commit,
    applyHistory,
    breakHistoryGroup,
    revertHistoryGroup,
    value,
    afterEmitRef,
  }
}

export type DocumentSession = ReturnType<typeof useDocumentSession>

export const useExternalDocumentValue = (session: DocumentSession) => {
  const {
    applyExternalValue,
    blocksRef,
    focusedRef,
    pendingExternalValueRef,
    value,
  } = session

  useEffect(() => {
    if (value === serializeBlocksToMarkdown(blocksRef.current)) {
      pendingExternalValueRef.current = null
      return
    }
    if (focusedRef.current) {
      pendingExternalValueRef.current = value
      return
    }
    applyExternalValue(value)
  }, [
    applyExternalValue,
    blocksRef,
    focusedRef,
    pendingExternalValueRef,
    value,
  ])

  const handleEditorFocusChange = useCallback(
    (stillFocused: boolean) => {
      focusedRef.current = stillFocused
      if (stillFocused || pendingExternalValueRef.current === null) return
      applyExternalValue(pendingExternalValueRef.current)
    },
    [applyExternalValue, focusedRef, pendingExternalValueRef],
  )

  return handleEditorFocusChange
}
