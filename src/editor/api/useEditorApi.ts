import { useCallback, useMemo, useRef } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { getPlainTextFromHtml } from '@/html/plainText'
import {
  readTextAtPath,
  updateTextAtPath,
  type BlockTextLocation,
} from '@/model/commands/textEdit'
import type { EditorBlock } from '@/model/types'
import type { ContentChange } from '../document/useDocumentSession'
import { insertPlainTextAtSelection } from '../selection/insertPlainText'
import {
  locateEditableElement,
  readSelectionSnapshot,
  type SelectionReadResult,
} from '../selection/selectionSnapshot'
import type { EditorMode } from '../types'
import type { EditorKeymap } from '../keymap/resolve'
import type { CaretDecorationController } from '../layout/CaretDecorationLayer'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { useIsomorphicLayoutEffect } from '../useIsomorphicLayoutEffect'
import type {
  DocumentEditorHandle,
  EditorDocumentBlock,
  EditorDocumentSnapshot,
  EditorEvent,
  EditorSelectionSnapshot,
  EditorSelectionToken,
  EditorShortcutInfo,
} from './types'

let apiInstanceCounter = 0

type InputSource = 'type' | 'delete' | 'paste' | 'cut'

type PendingInput = {
  source: InputSource
  insertedText?: string
}

type QueuedEvent =
  | ({ type: 'input' } & PendingInput)
  | { type: 'document'; source: 'external' | 'undo' | 'redo' | 'command' }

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

const getTargetKey = (target: BlockTextLocation) =>
  target.kind === 'block'
    ? 'block'
    : target.kind === 'list-item'
      ? `list:${target.itemId}`
      : target.kind === 'table-cell'
        ? `cell:${target.cellId}`
        : 'summary'

const mapInputSource = (inputType: string): InputSource | null => {
  if (inputType === 'deleteByCut') return 'cut'
  if (inputType.startsWith('delete')) return 'delete'
  if (inputType.startsWith('insertFrom')) return 'paste'
  if (inputType.startsWith('insert')) return 'type'
  return null
}

const diffInsertedText = (before: string, after: string) => {
  let start = 0
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  ) {
    start += 1
  }
  let beforeEnd = before.length
  let afterEnd = after.length
  while (
    beforeEnd > start &&
    afterEnd > start &&
    before[beforeEnd - 1] === after[afterEnd - 1]
  ) {
    beforeEnd -= 1
    afterEnd -= 1
  }
  return after.slice(start, afterEnd)
}

const readTargetText = (target: HTMLElement) =>
  target instanceof HTMLTextAreaElement
    ? target.value
    : (target.textContent ?? '')

const computeInsertedText = (
  editor: HTMLElement,
  target: HTMLElement,
  blocks: readonly EditorBlock[],
) => {
  const location = locateEditableElement(editor, target, blocks)
  if (!location) return ''
  const raw = readTextAtPath(blocks, location.path, location.target)
  if (raw === null) return ''
  const before =
    location.blockType === 'code' ? raw : getPlainTextFromHtml(raw)
  const after = readTargetText(target)
  if (before === after) return ''
  return diffInsertedText(before, after)
}

const toDocumentBlock = (block: EditorBlock): EditorDocumentBlock => {
  switch (block.type) {
    case 'paragraph':
    case 'quote':
      return { type: block.type, text: getPlainTextFromHtml(block.html) }
    case 'heading':
      return {
        type: 'heading',
        headingLevel: block.level,
        text: getPlainTextFromHtml(block.html),
      }
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return {
        type: block.type,
        text: block.items
          .map((item) => getPlainTextFromHtml(item.html))
          .join('\n'),
      }
    case 'code':
      return { type: 'code', text: block.code }
    case 'image':
      return { type: 'image', text: block.alt ?? block.url }
    case 'table':
      return {
        type: 'table',
        text: block.rows
          .map((row) =>
            row
              .map((cell) => getPlainTextFromHtml(cell.html))
              .join('\t'),
          )
          .join('\n'),
      }
    case 'divider':
      return { type: 'divider', text: '' }
    case 'details': {
      const children = block.blocks.map(toDocumentBlock)
      return {
        type: 'details',
        text: [
          getPlainTextFromHtml(block.summaryHtml),
          ...children.map((child) => child.text),
        ]
          .filter(Boolean)
          .join('\n'),
        children,
      }
    }
  }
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
    ): EditorEvent => {
      const event: EditorEvent = {
        type,
        revision: modelRef.current.getContentRevision(),
        composing: composingRef.current,
        focused: focusedRef.current,
        blockType: null,
        blockPath: null,
        selection: null,
      }
      if (result.status === 'inside') {
        const snapshot = result.snapshot
        event.blockType = snapshot.blockType
        event.blockPath = snapshot.path
        event.selection = {
          start: snapshot.selection.start,
          end: snapshot.selection.end,
          collapsed: snapshot.selection.collapsed,
          atBlockEnd: snapshot.selection.atBlockEnd,
        }
      }
      return { ...event, ...extra }
    },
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

  useIsomorphicLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    focusedRef.current = editor.contains(document.activeElement)
    const initial = readCurrent()
    syncState(initial)
    selectionSignatureRef.current = buildSelectionSignature(initial)
    lastHadSelectionRef.current = initial.status === 'inside'

    const targetInside = (event: Event) => {
      const target = event.target
      return target instanceof Node && editor.contains(target)
    }

    const handleSelectionChange = () => {
      const result = readCurrent()
      const previousHadSelection = lastHadSelectionRef.current
      syncState(result)
      const nextSelection = buildSelectionSignature(result)
      const previousSelection = selectionSignatureRef.current
      if (previousSelection === nextSelection) return
      selectionSignatureRef.current = nextSelection
      if (result.status === 'outside') return
      if (result.status !== 'inside' && !previousHadSelection) return
      emitEvent(buildEvent('selection', {}, result))
    }

    const handleSelect = (event: Event) => {
      if (!targetInside(event)) return
      handleSelectionChange()
    }

    const handleFocus = (event: FocusEvent) => {
      if (!targetInside(event)) return
      if (focusedRef.current) return
      focusedRef.current = true
      const result = readCurrent()
      syncState(result)
      emitEvent(buildEvent('focus', {}, result))
    }

    const handleBlur = (event: FocusEvent) => {
      if (!targetInside(event)) return
      const related = event.relatedTarget
      if (related instanceof Node && editor.contains(related)) return
      if (!focusedRef.current) return
      focusedRef.current = false
      const result = readCurrent()
      syncState(result)
      emitEvent(buildEvent('blur', {}, result))
    }

    const handleCompositionEndCapture = (event: Event) => {
      if (!targetInside(event)) return
      if (!composingRef.current) return
      const target =
        event.target instanceof HTMLElement ? event.target : null
      if (!target) return
      const compositionEvent = event as CompositionEvent
      const data =
        typeof compositionEvent.data === 'string'
          ? compositionEvent.data
          : undefined
      const inserted = data || computeInsertedText(editor, target, blocksRef.current)
      pendingInputRef.current = {
        source: 'type',
        ...(inserted ? { insertedText: inserted } : {}),
      }
    }

    const handleCompositionStart = (event: Event) => {
      if (!targetInside(event)) return
      if (composingRef.current) return
      composingRef.current = true
      suppressCompositionInputRef.current = false
      pendingInputRef.current = null
      const result = readCurrent()
      syncState(result)
      emitEvent(buildEvent('composition', {}, result))
    }

    const handleCompositionEnd = (event: Event) => {
      if (!targetInside(event)) return
      if (!composingRef.current) return
      composingRef.current = false
      suppressCompositionInputRef.current = true
      pendingInputRef.current = null
      const result = readCurrent()
      syncState(result)
      emitEvent(buildEvent('composition', {}, result))
    }

    const markPendingHistory = (source: 'undo' | 'redo') => {
      const token = {}
      pendingHistoryRef.current = { source, token }
      queueMicrotask(() => {
        if (pendingHistoryRef.current?.token === token) {
          pendingHistoryRef.current = null
        }
      })
    }

    const handleInputCapture = (event: Event) => {
      if (!targetInside(event)) return
      const target =
        event.target instanceof HTMLElement ? event.target : null
      if (!target) return
      const inputEvent = event as InputEvent
      const inputType =
        typeof inputEvent.inputType === 'string'
          ? inputEvent.inputType
          : undefined
      if (composingRef.current || inputEvent.isComposing === true) return
      if (inputType === 'insertCompositionText') {
        if (suppressCompositionInputRef.current) {
          suppressCompositionInputRef.current = false
        }
        pendingInputRef.current = null
        return
      }
      if (inputType === 'historyUndo' || inputType === 'historyRedo') {
        suppressCompositionInputRef.current = false
        markPendingHistory(inputType === 'historyUndo' ? 'undo' : 'redo')
        pendingInputRef.current = null
        return
      }
      if (!inputType) {
        pendingInputRef.current = null
        return
      }
      const source = mapInputSource(inputType)
      if (!source) {
        pendingInputRef.current = null
        return
      }
      suppressCompositionInputRef.current = false
      let insertedText: string | undefined
      if (source === 'type' || source === 'paste') {
        const data =
          typeof inputEvent.data === 'string' ? inputEvent.data : undefined
        if (data) {
          insertedText = data
        } else {
          const extracted = computeInsertedText(
            editor,
            target,
            blocksRef.current,
          )
          if (extracted) insertedText = extracted
        }
      }
      pendingInputRef.current = {
        source,
        ...(insertedText !== undefined ? { insertedText } : {}),
      }
    }

    const handleInputBubble = (event: Event) => {
      if (!targetInside(event)) return
      pendingInputRef.current = null
    }

    const handleKeyDownCapture = (event: Event) => {
      if (event.defaultPrevented) return
      if (!targetInside(event)) return
      const target =
        event.target instanceof HTMLElement ? event.target : null
      if (!target?.matches('.block-editor__code-textarea')) return
      const keyboardEvent = event as KeyboardEvent
      if (
        composingRef.current ||
        isComposingKeyboardEvent(keyboardEvent)
      ) {
        return
      }
      if (keymap.matches('editor:undo', keyboardEvent)) {
        markPendingHistory('undo')
      } else if (keymap.matches('editor:redo', keyboardEvent)) {
        markPendingHistory('redo')
      }
    }

    document.addEventListener('selectionchange', handleSelectionChange)
    document.addEventListener('select', handleSelect, true)
    document.addEventListener('focusin', handleFocus, true)
    document.addEventListener('focus', handleFocus, true)
    document.addEventListener('focusout', handleBlur, true)
    document.addEventListener('blur', handleBlur, true)
    document.addEventListener(
      'compositionend',
      handleCompositionEndCapture,
      true,
    )
    document.addEventListener('compositionstart', handleCompositionStart)
    document.addEventListener('compositionend', handleCompositionEnd)
    document.addEventListener('input', handleInputCapture, true)
    document.addEventListener('input', handleInputBubble)
    document.addEventListener('keydown', handleKeyDownCapture, true)
    const invalidateOnWindowInactive = () => {
      if (windowInactiveRef.current) {
        dismissCaretDecoration('invalid')
        return
      }
      windowInactiveRef.current = true
      generationRef.current += 1
      dismissCaretDecoration('invalid')
    }
    const handleWindowBlur = () => {
      invalidateOnWindowInactive()
    }
    const handleWindowFocus = () => {
      windowInactiveRef.current = false
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' || document.hidden) {
        invalidateOnWindowInactive()
      } else {
        windowInactiveRef.current = false
      }
    }
    window.addEventListener('blur', handleWindowBlur)
    window.addEventListener('focus', handleWindowFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange)
      document.removeEventListener('select', handleSelect, true)
      document.removeEventListener('focusin', handleFocus, true)
      document.removeEventListener('focus', handleFocus, true)
      document.removeEventListener('focusout', handleBlur, true)
      document.removeEventListener('blur', handleBlur, true)
      document.removeEventListener(
        'compositionend',
        handleCompositionEndCapture,
        true,
      )
      document.removeEventListener('compositionstart', handleCompositionStart)
      document.removeEventListener('compositionend', handleCompositionEnd)
      document.removeEventListener('input', handleInputCapture, true)
      document.removeEventListener('input', handleInputBubble)
      document.removeEventListener('keydown', handleKeyDownCapture, true)
      window.removeEventListener('blur', handleWindowBlur)
      window.removeEventListener('focus', handleWindowFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      pendingInputRef.current = null
      pendingHistoryRef.current = null
      eventQueueRef.current = []
    }
  }, [
    blocksRef,
    buildEvent,
    buildSelectionSignature,
    buildStateSignature,
    dismissCaretDecoration,
    editorRef,
    emitEvent,
    keymap,
    readCurrent,
    syncState,
  ])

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
    const cached = documentSnapshotCacheRef.current
    if (cached && cached.revision === revision) return cached.snapshot
    const snapshot: EditorDocumentSnapshot = {
      revision,
      blocks: blocksRef.current.map(toDocumentBlock),
    }
    documentSnapshotCacheRef.current = { revision, snapshot }
    return snapshot
  }, [blocksRef])

  const getSelectionSnapshot = useCallback((): EditorSelectionSnapshot | null => {
    const result = readCurrent()
    syncState(result)
    if (result.status !== 'inside') return null
    const snapshot = result.snapshot
    return {
      token: `${instanceIdRef.current}:${generationRef.current}`,
      revision: modelRef.current.getContentRevision(),
      focused: focusedRef.current,
      editable: snapshot.editable,
      composing: composingRef.current,
      block: { type: snapshot.blockType, path: snapshot.path },
      selection: {
        start: snapshot.selection.start,
        end: snapshot.selection.end,
        collapsed: snapshot.selection.collapsed,
        atBlockEnd: snapshot.selection.atBlockEnd,
        textBefore: snapshot.selection.textBefore,
        selectedText: snapshot.selection.selectedText,
        textAfter: snapshot.selection.textAfter,
      },
      formats: { ...snapshot.formats },
    }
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

  const handleCaretDecorationAutoHide = useCallback(
    (reason: 'invalid' | 'no-space') => {
      dismissCaretDecoration(reason)
    },
    [dismissCaretDecoration],
  )

  const handle: DocumentEditorHandle = useMemo(
    () => ({
      getDocumentSnapshot,
      getSelectionSnapshot,
      getShortcuts,
      insertText,
      setCaretDecoration,
      clearCaretDecoration,
    }),
    [
      clearCaretDecoration,
      getDocumentSnapshot,
      getSelectionSnapshot,
      getShortcuts,
      insertText,
      setCaretDecoration,
    ],
  )

  return {
    handle,
    caretDecorationRef,
    onCaretDecorationAutoHide: handleCaretDecorationAutoHide,
  }
}
