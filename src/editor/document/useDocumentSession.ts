import { useCallback, useEffect, useRef, useState } from 'react'

import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { serializeBlocksToMarkdown } from '@/markdown/serializeMarkdown'
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '@/model/history'
import type { EditorBlock } from '@/model/types'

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

  onChangeRef.current = onChange
  disabledRef.current = disabled

  const applyExternalValue = useCallback((nextValue: string) => {
    const parsed = parseMarkdownToBlocks(nextValue)
    blocksRef.current = parsed
    historyRef.current = createHistory(parsed)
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

  const commit = useCallback(
    (next: EditorBlock[]) => {
      if (disabledRef.current) return
      historyRef.current = pushHistory(historyRef.current, next)
      emit(next)
    },
    [emit],
  )

  const applyHistory = useCallback(
    (direction: 'undo' | 'redo') => {
      if (disabledRef.current) return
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
