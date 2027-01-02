import { isHostContent } from '../hostContent'
import type { RefObject } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import type { EditorBlock } from '@/model/types'
import type { EditorKeymap } from '../keymap/resolve'
import type { SelectionReadResult } from '../selection/selectionSnapshot'
import { useIsomorphicLayoutEffect } from '../useIsomorphicLayoutEffect'
import {
  computeInsertedText,
  mapInputSource,
  type PendingInput,
  type QueuedEvent,
} from './editorApiHelpers'
import type { EditorEvent } from './types'

type PendingHistory = {
  source: 'undo' | 'redo'
  token: object
}

type UseEditorDomEventsOptions = {
  editorRef: RefObject<HTMLDivElement | null>
  blocksRef: RefObject<EditorBlock[]>
  keymap: EditorKeymap
  pendingInputRef: RefObject<PendingInput | null>
  pendingHistoryRef: RefObject<PendingHistory | null>
  composingRef: RefObject<boolean>
  suppressCompositionInputRef: RefObject<boolean>
  focusedRef: RefObject<boolean>
  selectionSignatureRef: RefObject<string | null>
  lastHadSelectionRef: RefObject<boolean>
  windowInactiveRef: RefObject<boolean>
  eventQueueRef: RefObject<QueuedEvent[]>
  generationRef: RefObject<number>
  readCurrent: () => SelectionReadResult
  syncState: (result: SelectionReadResult) => boolean
  buildSelectionSignature: (result: SelectionReadResult) => string
  buildEvent: (
    type: EditorEvent['type'],
    extra?: Partial<EditorEvent>,
    result?: SelectionReadResult,
  ) => EditorEvent
  emitEvent: (event: EditorEvent) => void
  dismissCaretDecoration: (reason?: 'invalid' | 'no-space') => void
}

export const useEditorDomEvents = ({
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
}: UseEditorDomEventsOptions) => {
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
      return target instanceof Node && editor.contains(target) && !isHostContent(target)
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
      if (related instanceof Node && editor.contains(related) && !isHostContent(related)) return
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
      const inserted =
        data || computeInsertedText(editor, target, blocksRef.current)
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
    dismissCaretDecoration,
    editorRef,
    emitEvent,
    keymap,
    readCurrent,
    syncState,
  ])
}
