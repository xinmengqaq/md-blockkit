import { useCallback, useMemo, useRef } from 'react'

import { getBlockAtPath, updateTextAtPath } from '@/model/commands/textEdit'
import type { ContentChange } from '../document/useDocumentSession'
import { insertPlainTextAtSelection } from '../selection/insertPlainText'
import {
  readSelectionSnapshot,
  type SelectionReadResult,
} from '../selection/selectionSnapshot'
import type { EditorMode } from '../types'
import type { EditorKeymap } from '../keymap/resolve'
import type { CaretDecorationController } from '../layout/CaretDecorationLayer'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { useIsomorphicLayoutEffect } from '../useIsomorphicLayoutEffect'
import {
  findDocumentBlockElement,
  getTargetKey,
  readCachedDocumentSnapshot,
  toEditorEvent,
  toSelectionSnapshot,
  type PendingInput,
  type QueuedEvent,
} from './editorApiHelpers'
import { createBlockCommands } from './blockCommands'
import { useEditorDomEvents } from './useEditorDomEvents'
import type {
  DocumentEditorHandle,
  EditorDocumentSnapshot,
  EditorEvent,
  EditorScrollToHeadingOptions,
  EditorSelectionSnapshot,
  EditorSelectionToken,
  EditorShortcutInfo,
} from './types'

let apiInstanceCounter = 0

type UseEditorApiOptions = {
  model: BlockEditorModel
  value: string
  mode: EditorMode
  readOnly: boolean
  disabled: boolean
  onEditorEvent?: (event: EditorEvent) => void
  onCaretDecorationEnd?: (reason: 'invalid' | 'no-space') => void
  keymap: EditorKeymap
  getShortcutsCatalog: () => readonly EditorShortcutInfo[]
}

export const useEditorApi = ({
  model,
  value,
  mode,
  readOnly,
  disabled,
  onEditorEvent,
  onCaretDecorationEnd,
  keymap,
  getShortcutsCatalog,
}: UseEditorApiOptions) => {
  const {
    editorRef,
    blocksRef,
    onContentChangeRef,
    pendingExternalValueRef,
  } = model
  const modelRef = useRef(model)
  const handlerRef = useRef(onEditorEvent)
  const modeRef = useRef(mode)
  const readOnlyRef = useRef(readOnly)
  const disabledRef = useRef(disabled)
  modelRef.current = model
  handlerRef.current = onEditorEvent
  modeRef.current = mode
  readOnlyRef.current = readOnly
  disabledRef.current = disabled

  const caretDecorationRef = useRef<CaretDecorationController | null>(null)
  const decorationTokenRef = useRef<string | null>(null)
  const onCaretDecorationEndRef = useRef(onCaretDecorationEnd)
  const windowInactiveRef = useRef(false)
  onCaretDecorationEndRef.current = onCaretDecorationEnd

  const instanceIdRef = useRef<string | null>(null)
  if (instanceIdRef.current === null) {
    apiInstanceCounter += 1
    instanceIdRef.current = `mbk-editor-${apiInstanceCounter}`
  }

  const focusedRef = useRef(false)
  const composingRef = useRef(false)
  const suppressCompositionInputRef = useRef(false)
  const pendingInputRef = useRef<PendingInput | null>(null)
  const pendingHistoryRef = useRef<{
    source: 'undo' | 'redo'
    token: object
  } | null>(null)
  const notifiedPendingExternalValueRef = useRef<string | null>(null)
  const eventQueueRef = useRef<QueuedEvent[]>([])
  const generationRef = useRef(0)
  const stateSignatureRef = useRef<string | null>(null)
  const selectionSignatureRef = useRef<string | null>(null)
  const lastHadSelectionRef = useRef(false)
  const documentSnapshotCacheRef = useRef<{
    revision: number
    snapshot: EditorDocumentSnapshot
  } | null>(null)

  const readCurrent = useCallback(
    () => readSelectionSnapshot(editorRef.current, blocksRef.current),
    [editorRef, blocksRef],
  )

  const buildStateSignature = useCallback((result: SelectionReadResult) => {
    const base = [
      readOnlyRef.current ? '1' : '0',
      disabledRef.current ? '1' : '0',
      modeRef.current,
      focusedRef.current ? '1' : '0',
      composingRef.current ? '1' : '0',
      modelRef.current.getContentRevision(),
    ].join('|')
    if (result.status !== 'inside') return `${base}|${result.status}`
    const snapshot = result.snapshot
    return [
      base,
      'inside',
      snapshot.blockId,
      snapshot.blockType,
      snapshot.path.join('.'),
      getTargetKey(snapshot.target),
      snapshot.editable ? '1' : '0',
      snapshot.selection.start,
      snapshot.selection.end,
      snapshot.selection.collapsed ? '1' : '0',
      snapshot.selection.atBlockEnd ? '1' : '0',
      snapshot.domRangeKey,
      snapshot.selection.textBefore,
      snapshot.selection.selectedText,
      snapshot.selection.textAfter,
      snapshot.formats.strong ? '1' : '0',
      snapshot.formats.em ? '1' : '0',
      snapshot.formats.u ? '1' : '0',
      snapshot.formats.del ? '1' : '0',
      snapshot.formats.code ? '1' : '0',
      snapshot.formats.link ? '1' : '0',
    ].join('\u0000')
  }, [])

  const buildSelectionSignature = useCallback(
    (result: SelectionReadResult) => {
      if (result.status !== 'inside') return result.status
      const snapshot = result.snapshot
      return [
        'inside',
        snapshot.blockId,
        snapshot.blockType,
        snapshot.path.join('.'),
        getTargetKey(snapshot.target),
        snapshot.selection.start,
        snapshot.selection.end,
        snapshot.selection.collapsed ? '1' : '0',
        snapshot.selection.selectedText,
        snapshot.domRangeKey,
      ].join('|')
    },
    [],
  )

  const dismissCaretDecoration = useCallback(
    (reason?: 'invalid' | 'no-space') => {
      const wasShown = decorationTokenRef.current !== null
      decorationTokenRef.current = null
      caretDecorationRef.current?.clear()
      if (wasShown && reason) {
        onCaretDecorationEndRef.current?.(reason)
      }
    },
    [caretDecorationRef],
  )

  const syncState = useCallback(
    (result: SelectionReadResult) => {
      const next = buildStateSignature(result)
      const changed = stateSignatureRef.current !== next
      if (changed) {
        if (stateSignatureRef.current !== null) {
          generationRef.current += 1
          dismissCaretDecoration('invalid')
        }
        stateSignatureRef.current = next
      }
      lastHadSelectionRef.current = result.status === 'inside'
      return changed
    },
    [buildStateSignature, dismissCaretDecoration],
  )

  const emitEvent = useCallback((event: EditorEvent) => {
    handlerRef.current?.(event)
  }, [])

  const buildEvent = useCallback(
    (
      type: EditorEvent['type'],
      extra: Partial<EditorEvent> = {},
      result: SelectionReadResult = readCurrent(),
    ): EditorEvent =>
      toEditorEvent(type, extra, result, {
        revision: modelRef.current.getContentRevision(),
        composing: composingRef.current,
        focused: focusedRef.current,
      }),
    [readCurrent],
  )

  const handleContentChange = useCallback((change: ContentChange) => {
    if (change.source !== 'external') {
      notifiedPendingExternalValueRef.current = null
    }
    const pendingHistory = pendingHistoryRef.current
    if (change.source === 'update' && pendingHistory) {
      pendingHistoryRef.current = null
      pendingInputRef.current = null
      eventQueueRef.current.push({
        type: 'document',
        source: pendingHistory.source,
      })
      return
    }
    const pending = pendingInputRef.current
    pendingInputRef.current = null
    if (pending) {
      eventQueueRef.current.push({ type: 'input', ...pending })
      return
    }
    if (change.source === 'external') {
      if (notifiedPendingExternalValueRef.current !== null) {
        notifiedPendingExternalValueRef.current = null
        return
      }
      eventQueueRef.current.push({ type: 'document', source: 'external' })
      return
    }
    if (change.source === 'undo' || change.source === 'redo') {
      eventQueueRef.current.push({ type: 'document', source: change.source })
      return
    }
    eventQueueRef.current.push({ type: 'document', source: 'command' })
  }, [])

  const flushEventQueue = useCallback(() => {
    if (!eventQueueRef.current.length) return
    const queue = eventQueueRef.current
    eventQueueRef.current = []
    for (const item of queue) {
      const result = readCurrent()
      syncState(result)
      if (item.type === 'input') {
        emitEvent(
          buildEvent(
            'input',
            {
              source: item.source,
              ...(item.insertedText !== undefined
                ? { insertedText: item.insertedText }
                : {}),
            },
            result,
          ),
        )
      } else {
        emitEvent(buildEvent('document', { source: item.source }, result))
      }
    }
  }, [buildEvent, emitEvent, readCurrent, syncState])

  useIsomorphicLayoutEffect(() => {
    onContentChangeRef.current = handleContentChange
    return () => {
      if (onContentChangeRef.current === handleContentChange) {
        onContentChangeRef.current = null
      }
    }
  }, [handleContentChange, onContentChangeRef])

  useEditorDomEvents({
    editorRef,
    blocksRef,
    keymap,
    pendingInputRef,
    pendingHistoryRef,
    composingRef,
    suppressCompositionInputRef,
    focusedRef,
    selectionSignatureRef,
    lastHadSelectionRef,
    windowInactiveRef,
    eventQueueRef,
    generationRef,
    readCurrent,
    syncState,
    buildSelectionSignature,
    buildEvent,
    emitEvent,
    dismissCaretDecoration,
  })

  useIsomorphicLayoutEffect(() => {
    const result = readCurrent()
    syncState(result)
  }, [disabled, mode, readOnly, readCurrent, syncState])

  useIsomorphicLayoutEffect(() => {
    if (pendingExternalValueRef.current !== value) {
      if (pendingExternalValueRef.current === null) {
        notifiedPendingExternalValueRef.current = null
      }
      return
    }
    notifiedPendingExternalValueRef.current = value
    generationRef.current += 1
    dismissCaretDecoration('invalid')
    emitEvent(buildEvent('document', { source: 'external' }))
  }, [
    buildEvent,
    dismissCaretDecoration,
    emitEvent,
    pendingExternalValueRef,
    value,
  ])

  useIsomorphicLayoutEffect(() => {
    flushEventQueue()
  }, [flushEventQueue, model.blocks])

  const getDocumentSnapshot = useCallback((): EditorDocumentSnapshot => {
    const revision = modelRef.current.getContentRevision()
    const next = readCachedDocumentSnapshot(
      revision,
      blocksRef.current,
      documentSnapshotCacheRef.current,
      instanceIdRef.current!,
    )
    documentSnapshotCacheRef.current = next
    return next.snapshot
  }, [blocksRef])

  const getSelectionSnapshot = useCallback((): EditorSelectionSnapshot | null => {
    const result = readCurrent()
    syncState(result)
    if (result.status !== 'inside') return null
    return toSelectionSnapshot(result.snapshot, {
      token: `${instanceIdRef.current}:${generationRef.current}`,
      revision: modelRef.current.getContentRevision(),
      focused: focusedRef.current,
      composing: composingRef.current,
    })
  }, [readCurrent, syncState])

  const getShortcuts = useCallback((): readonly EditorShortcutInfo[] => {
    return getShortcutsCatalog()
  }, [getShortcutsCatalog])

  const insertText = useCallback(
    (
      text: string,
      options: { expectedToken: EditorSelectionToken },
    ): boolean => {
      if (!text) return false
      if (disabledRef.current || readOnlyRef.current) return false
      if (modeRef.current === 'read') return false
      if (composingRef.current) return false
      if (pendingExternalValueRef.current !== null) return false

      const result = readCurrent()
      if (result.status !== 'inside') return false
      const snapshot = result.snapshot
      syncState(result)
      const currentToken = `${instanceIdRef.current}:${generationRef.current}`
      if (!options || options.expectedToken !== currentToken) return false

      const html = insertPlainTextAtSelection(snapshot, text)
      if (html === null) return false
      const nextBlocks = updateTextAtPath(
        blocksRef.current,
        snapshot.path,
        snapshot.target,
        html,
      )
      modelRef.current.commit(nextBlocks)
      flushEventQueue()
      return true
    },
    [
      blocksRef,
      flushEventQueue,
      pendingExternalValueRef,
      readCurrent,
      syncState,
    ],
  )

  const setCaretDecoration = useCallback(
    (
      request: Parameters<DocumentEditorHandle['setCaretDecoration']>[0],
    ): 'shown' | 'invalid' | 'no-space' => {
      // 每次请求都替换当前装饰；同步失败不回调，保持无装饰状态
      dismissCaretDecoration()
      if (
        !request ||
        typeof request.text !== 'string' ||
        request.text.length === 0 ||
        (request.className !== undefined &&
          typeof request.className !== 'string')
      ) {
        return 'invalid'
      }
      if (
        disabledRef.current ||
        readOnlyRef.current ||
        modeRef.current === 'read' ||
        composingRef.current ||
        pendingExternalValueRef.current !== null
      ) {
        return 'invalid'
      }
      const result = readCurrent()
      syncState(result)
      if (result.status !== 'inside') return 'invalid'
      const snapshot = result.snapshot
      if (!snapshot.editable || !snapshot.range) return 'invalid'
      if (!snapshot.range.collapsed || !snapshot.selection.collapsed) {
        return 'invalid'
      }
      const currentToken = `${instanceIdRef.current}:${generationRef.current}`
      if (request.token !== currentToken) return 'invalid'
      const editor = editorRef.current
      const controller = caretDecorationRef.current
      if (!editor || !controller || !editor.contains(snapshot.element)) {
        return 'invalid'
      }
      const status = controller.show({
        editor,
        editable: snapshot.element,
        range: snapshot.range.cloneRange(),
        text: request.text,
        className: request.className,
      })
      if (status !== 'shown') return status
      decorationTokenRef.current = currentToken
      return 'shown'
    },
    [
      caretDecorationRef,
      dismissCaretDecoration,
      editorRef,
      pendingExternalValueRef,
      readCurrent,
      syncState,
    ],
  )

  const clearCaretDecoration = useCallback(() => {
    dismissCaretDecoration()
  }, [dismissCaretDecoration])

  const scrollToHeading = useCallback(
    (
      path: readonly number[],
      options?: EditorScrollToHeadingOptions,
    ): boolean => {
      if (!Array.isArray(path) || path.length === 0) return false
      const block = getBlockAtPath(blocksRef.current, path)
      if (!block || block.type !== 'heading') return false
      const editor = editorRef.current
      if (!editor) return false
      const wrapper = findDocumentBlockElement(editor, block.id)
      const heading = wrapper?.querySelector<HTMLElement>(
        '.block-editor__heading',
      )
      if (!heading || typeof heading.scrollIntoView !== 'function') return false
      heading.scrollIntoView({
        behavior: options?.behavior === 'smooth' ? 'smooth' : 'auto',
        block: options?.align === 'center' ? 'center' : 'start',
        inline: 'nearest',
      })
      return true
    },
    [blocksRef, editorRef],
  )

  const handleCaretDecorationAutoHide = useCallback(
    (reason: 'invalid' | 'no-space') => {
      dismissCaretDecoration(reason)
    },
    [dismissCaretDecoration],
  )

  const blockCommands = useMemo(() => createBlockCommands(
    instanceIdRef.current!,
    () => editorRef.current && !readOnlyRef.current && !disabledRef.current &&
      modeRef.current !== 'read' && !composingRef.current && pendingExternalValueRef.current === null
      ? modelRef.current : null,
    readCurrent,
    flushEventQueue,
  ), [editorRef, flushEventQueue, pendingExternalValueRef, readCurrent])

  const handle: DocumentEditorHandle = useMemo(
    () => ({
      ...blockCommands,
      getDocumentSnapshot,
      getSelectionSnapshot,
      getShortcuts,
      insertText,
      setCaretDecoration,
      clearCaretDecoration,
      scrollToHeading,
    }),
    [
      blockCommands,
      clearCaretDecoration,
      getDocumentSnapshot,
      getSelectionSnapshot,
      getShortcuts,
      insertText,
      scrollToHeading,
      setCaretDecoration,
    ],
  )

  return {
    handle,
    caretDecorationRef,
    onCaretDecorationAutoHide: handleCaretDecorationAutoHide,
  }
}
