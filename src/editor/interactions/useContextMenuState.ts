import { useCallback, useEffect, useRef, useState } from 'react'

import { getInlineFormatState } from '../selection/inlineFormat'
import {
  getEditorSelection,
  resolveEditorSelection,
  type EditorSelection,
} from '../selection/selectionRange'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type {
  DismissContextMenuOptions,
  EditorContextMenuState,
  TextContextMenuState,
} from './contextMenuTypes'

type UseContextMenuStateOptions = {
  model: BlockEditorModel
  readOnly: boolean
  disabled: boolean
}

export const useContextMenuState = ({
  model,
  readOnly,
  disabled,
}: UseContextMenuStateOptions) => {
  const [contextMenu, setContextMenuState] =
    useState<EditorContextMenuState | null>(null)
  const contextMenuRef = useRef<EditorContextMenuState | null>(null)
  const textSelectionRef = useRef<EditorSelection | null>(null)

  const updateContextMenu = useCallback(
    (next: EditorContextMenuState | null) => {
      contextMenuRef.current = next
      setContextMenuState(next)
    },
    [],
  )

  const isContextMenuOpen = useCallback(
    () => contextMenuRef.current !== null,
    [],
  )

  useEffect(() => {
    if (readOnly || disabled) return
    const updateTextSelection = () => {
      textSelectionRef.current = getEditorSelection(model.editorRef.current)
    }
    document.addEventListener('selectionchange', updateTextSelection)
    return () =>
      document.removeEventListener('selectionchange', updateTextSelection)
  }, [disabled, model, readOnly])

  const clearBrowserSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges()
    textSelectionRef.current = null
  }, [])

  const restoreTextSelection = useCallback((selection: EditorSelection) => {
    const resolved = resolveEditorSelection(selection)
    if (!resolved.editable.isConnected) return
    resolved.editable.focus()
    const browserSelection = window.getSelection()
    browserSelection?.removeAllRanges()
    browserSelection?.addRange(resolved.range)
  }, [])

  const dismissContextMenu = useCallback(
    (options: DismissContextMenuOptions = {}) => {
      const current = contextMenuRef.current
      updateContextMenu(null)
      const keepSelection = options.keepSelection ?? false
      if (!keepSelection) {
        clearBrowserSelection()
      }
      if (!options.restoreFocus) return
      if (current?.kind === 'text') {
        if (keepSelection) restoreTextSelection(current.selection)
        return
      }
      if (current?.returnFocus?.isConnected) {
        current.returnFocus.focus()
      }
    },
    [clearBrowserSelection, restoreTextSelection, updateContextMenu],
  )

  useEffect(() => {
    if (!readOnly && !disabled) return
    dismissContextMenu()
  }, [disabled, dismissContextMenu, readOnly])

  const showTextMenu = useCallback(
    (selection: EditorSelection, x: number, y: number) => {
      const next: TextContextMenuState = {
        kind: 'text',
        x,
        y,
        selection,
        formats: getInlineFormatState(selection),
        returnFocus: selection.editable,
      }
      updateContextMenu(next)
    },
    [updateContextMenu],
  )

  return {
    contextMenu,
    contextMenuRef,
    textSelectionRef,
    updateContextMenu,
    isContextMenuOpen,
    clearBrowserSelection,
    restoreTextSelection,
    dismissContextMenu,
    showTextMenu,
  }
}
