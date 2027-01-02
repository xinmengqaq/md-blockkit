import { useCallback, useRef, useState } from 'react'

import {
  restoreDocument,
  splitDocument,
  type EditorExtensionEntry,
} from '@/markdown/extensions'
import type { DocumentEditorProps } from '../types'
import { useIsomorphicLayoutEffect } from '../useIsomorphicLayoutEffect'
import { createParagraphBlock } from '@/model/blockModel'
import { serializeSnapshot } from '@/markdown/serializeMarkdown'
import {
  coalesceHistory,
  createHistory,
  pushHistory,
  redoHistory,
  setHistorySelection,
  undoHistory,
  type HistoryCommitOptions,
} from '@/model/history'
import type { BlockSelectionSnapshot, EditorBlock } from '@/model/types'

const HISTORY_COALESCE_MS = 800

export type ContentChangeSource = 'update' | 'external' | 'undo' | 'redo'

export type ContentChange = {
  revision: number
  source: ContentChangeSource
}

export const useDocumentSession = (
  value: string,
  onChange: (value: string) => void,
  disabled = false,
  entries?: readonly EditorExtensionEntry[],
  onExtensionChange?: DocumentEditorProps['onExtensionChange'],
) => {
  const [blocks, setBlocks] = useState(() => restoreDocument(value, entries))
  const blocksRef = useRef(blocks)
  const historyRef = useRef(createHistory(blocks))
  const focusedRef = useRef(false)
  const pendingExternalValueRef = useRef<string | null>(null)
  const onChangeRef = useRef(onChange)
  const extensionChangeRef = useRef(onExtensionChange)
  const entriesRef = useRef(entries)
  const originalRef = useRef({ markdown: value, blocks })
  const emittedRef = useRef<ReturnType<typeof splitDocument> | null>(null)
  extensionChangeRef.current = onExtensionChange
  entriesRef.current = entries
  const afterEmitRef = useRef<(next: EditorBlock[]) => void>(() => {})
  const disabledRef = useRef(disabled)
  const historyGroupRef = useRef<{ key: string; at: number } | null>(null)
  const restoreSelectionRef = useRef<
    ((selection: BlockSelectionSnapshot | null) => void) | null
  >(null)
  const [tailDraftId, setTailDraftId] = useState<string | null>(null)
  const tailDraftRef = useRef<string | null>(null)
  const [documentRevision, setDocumentRevision] = useState(0)
  const documentRevisionRef = useRef(0)
  const contentRevisionRef = useRef(0)
  const onContentChangeRef = useRef<((change: ContentChange) => void) | null>(
    null,
  )

  onChangeRef.current = onChange
  disabledRef.current = disabled

  const notifyContentChange = useCallback((source: ContentChangeSource) => {
    contentRevisionRef.current += 1
    onContentChangeRef.current?.({
      revision: contentRevisionRef.current,
      source,
    })
  }, [])

  const applyExternalValue = useCallback(
    (nextValue: string) => {
      const previous = blocksRef.current
      const entries =
        entriesRef.current ??
        (previous.some((block) => block.type === 'extension')
          ? splitDocument(previous).entries
          : undefined)
      const parsed = restoreDocument(nextValue, entries)
      originalRef.current = { markdown: nextValue, blocks: parsed }
      emittedRef.current = null
      blocksRef.current = parsed
      historyRef.current = createHistory(parsed)
      historyGroupRef.current = null
      tailDraftRef.current = null
      setTailDraftId(null)
      notifyContentChange('external')
      documentRevisionRef.current += 1
      setDocumentRevision(documentRevisionRef.current)
      setBlocks(parsed)
      pendingExternalValueRef.current = null
      return parsed
    },
    [notifyContentChange],
  )

  const emit = useCallback(
    (next: EditorBlock[], source: ContentChangeSource = 'update') => {
      const previous = blocksRef.current
      const changed = next !== previous
      blocksRef.current = next
      if (changed) notifyContentChange(source)
      setBlocks(next)
      if (
        extensionChangeRef.current ||
        entriesRef.current ||
        previous.some((block) => block.type === 'extension') ||
        next.some((block) => block.type === 'extension')
      ) {
        const snapshot = splitDocument(next, originalRef.current)
        emittedRef.current = snapshot
        onChangeRef.current(snapshot.markdown)
        extensionChangeRef.current?.(snapshot.entries, snapshot.markdown)
      } else {
        emittedRef.current = null
        onChangeRef.current(serializeSnapshot(next))
      }
      afterEmitRef.current(next)
    },
    [notifyContentChange],
  )

  const appendTailDraft = useCallback(
    (afterBlockId?: string) => {
      if (disabledRef.current) return null
      const existing = tailDraftRef.current
      if (
        existing &&
        blocksRef.current.some((block) => block.id === existing)
      ) {
        return existing
      }
      const paragraph = createParagraphBlock()
      const current = blocksRef.current
      const anchorIndex = afterBlockId
        ? current.findIndex((block) => block.id === afterBlockId)
        : current.length - 1
      const insertIndex = anchorIndex >= 0 ? anchorIndex + 1 : current.length
      const next = [
        ...current.slice(0, insertIndex),
        paragraph,
        ...current.slice(insertIndex),
      ]
      blocksRef.current = next
      notifyContentChange('update')
      setBlocks(next)
      tailDraftRef.current = paragraph.id
      setTailDraftId(paragraph.id)
      return paragraph.id
    },
    [notifyContentChange],
  )

  const appendFillParagraphs = useCallback(
    (count: number) => {
      if (count <= 0) return
      const next = [
        ...blocksRef.current,
        ...Array.from({ length: count }, () => createParagraphBlock()),
      ]
      blocksRef.current = next
      notifyContentChange('update')
      if (
        historyRef.current.past.length === 0 &&
        historyRef.current.future.length === 0
      ) {
        historyRef.current = createHistory(
          next,
          historyRef.current.presentSelection,
        )
      } else {
        historyRef.current = { ...historyRef.current, present: next }
      }
      setBlocks(next)
    },
    [notifyContentChange],
  )

  const discardTailDraft = useCallback(
    (blockId?: string) => {
      const currentDraft = tailDraftRef.current
      if (!currentDraft || (blockId && blockId !== currentDraft)) return
      tailDraftRef.current = null
      setTailDraftId(null)
      if (!blocksRef.current.some((block) => block.id === currentDraft)) return
      const next = blocksRef.current.filter(
        (block) => block.id !== currentDraft,
      )
      if (!next.length) return
      blocksRef.current = next
      notifyContentChange('update')
      setBlocks(next)
    },
    [notifyContentChange],
  )

  const breakHistoryGroup = useCallback(() => {
    historyGroupRef.current = null
  }, [])

  const recordSelectionSnapshot = useCallback(
    (selection: BlockSelectionSnapshot | null) => {
      historyRef.current = setHistorySelection(historyRef.current, selection)
    },
    [],
  )

  const revertHistoryGroup = useCallback(
    (key: string) => {
      if (disabledRef.current) return false
      const group = historyGroupRef.current
      if (!group || group.key !== key) return false
      const history = historyRef.current
      const previous = history.past.at(-1)
      if (!previous) return false
      const previousSelection = history.pastSelections.at(-1) ?? null
      historyRef.current = {
        past: history.past.slice(0, -1),
        present: previous,
        future: [],
        pastSelections: history.pastSelections.slice(0, -1),
        presentSelection: previousSelection,
        futureSelections: [],
      }
      historyGroupRef.current = null
      emit(previous)
      restoreSelectionRef.current?.(previousSelection)
      return true
    },
    [emit],
  )

  const getHistorySnapshots = useCallback(
    () => [
      blocksRef.current,
      historyRef.current.present,
      ...historyRef.current.past,
      ...historyRef.current.future,
    ],
    [],
  )

  const getDocumentRevision = useCallback(() => documentRevisionRef.current, [])

  const getContentRevision = useCallback(() => contentRevisionRef.current, [])

  const commit = useCallback(
    (next: EditorBlock[], options?: HistoryCommitOptions) => {
      if (disabledRef.current) return
      const now = Date.now()
      const group = historyGroupRef.current
      const canCoalesce =
        options?.historyKey !== undefined &&
        group?.key === options.historyKey &&
        now - group.at < (options.mergeWindowMs ?? HISTORY_COALESCE_MS)
      historyRef.current = canCoalesce
        ? coalesceHistory(historyRef.current, next)
        : pushHistory(historyRef.current, next)
      historyGroupRef.current =
        options?.historyKey === undefined
          ? null
          : { key: options.historyKey, at: now }
      if (tailDraftRef.current) {
        tailDraftRef.current = null
        setTailDraftId(null)
      }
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
      if (tailDraftRef.current) {
        tailDraftRef.current = null
        setTailDraftId(null)
      }
      emit(next.present, direction)
      restoreSelectionRef.current?.(next.presentSelection)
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
    recordSelectionSnapshot,
    restoreSelectionRef,
    tailDraftId,
    appendTailDraft,
    appendFillParagraphs,
    discardTailDraft,
    documentRevision,
    getHistorySnapshots,
    getDocumentRevision,
    getContentRevision,
    onContentChangeRef,
    value,
    entries,
    emittedRef,
    afterEmitRef,
  }
}

export type DocumentSession = ReturnType<typeof useDocumentSession>

const sameExtensionEntries = (
  a?: readonly EditorExtensionEntry[],
  b?: readonly EditorExtensionEntry[],
) =>
  a === b ||
  (a &&
    b &&
    a.length === b.length &&
    a.every(({ name, data, offset, context }, index) => {
      const item = b[index]
      return (
        name === item.name &&
        data === item.data &&
        offset === item.offset &&
        context === item.context
      )
    }))

export const useExternalDocumentValue = (session: DocumentSession) => {
  const {
    applyExternalValue,
    blocksRef,
    focusedRef,
    pendingExternalValueRef,
    value,
  } = session
  const { entries, emittedRef } = session
  const lastHandledValueRef = useRef({ value, entries })

  useIsomorphicLayoutEffect(() => {
    const last = lastHandledValueRef.current
    if (last.value === value && sameExtensionEntries(last.entries, entries))
      return
    lastHandledValueRef.current = { value, entries }
    const current = emittedRef.current
    const sameEntries =
      !entries || sameExtensionEntries(entries, current?.entries)
    if (
      value === (current?.markdown ?? serializeSnapshot(blocksRef.current)) &&
      sameEntries
    ) {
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
    entries,
    emittedRef,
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
