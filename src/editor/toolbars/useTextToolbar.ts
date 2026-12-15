import {
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import type { BlockEditorModel } from '../useBlockEditorModel'
import {
  commitEditorSelection,
  getEditorSelection,
  resolveEditorSelection,
  type EditorSelection,
} from '../selection/selectionRange'
import { selectEditorWordAtPoint } from '../selection/caret'
import {
  normalizeEditorLink,
  setSelectionLink,
} from '../selection/inlineFormat'

const isSameTextSelection = (
  current: EditorSelection | null,
  next: EditorSelection | null,
) =>
  current?.editable === next?.editable &&
  current?.start === next?.start &&
  current?.end === next?.end

export const useTextToolbar = (
  model: BlockEditorModel,
  readOnly: boolean,
  disabled: boolean,
) => {
  const [textSelection, setTextSelection] = useState<EditorSelection | null>(
    null,
  )
  const textSelectionRef = useRef<EditorSelection | null>(null)
  const pendingContextSelectionRef = useRef<EditorSelection | null>(null)
  textSelectionRef.current = textSelection

  const dismissTextToolbar = useCallback(() => {
    pendingContextSelectionRef.current = null
    textSelectionRef.current = null
    setTextSelection(null)
    window.getSelection()?.removeAllRanges()
  }, [])

  useEffect(() => {
    if (readOnly || disabled) {
      dismissTextToolbar()
      return
    }
    const updateTextSelection = () => {
      const next = getEditorSelection(model.editorRef.current)
      if (!next && pendingContextSelectionRef.current) return
      textSelectionRef.current = next
      setTextSelection((current) =>
        isSameTextSelection(current, next) ? current : next,
      )
      if (next) {
        model.setInsertAfterId(null)
        model.setToolbarBlockId(null)
        model.setShortcutDrawerOpen(false)
      }
    }
    document.addEventListener('selectionchange', updateTextSelection)
    return () =>
      document.removeEventListener('selectionchange', updateTextSelection)
  }, [dismissTextToolbar, model, readOnly, disabled])

  const runTextCommand = (command: (selection: EditorSelection) => void) => {
    if (readOnly || disabled) return
    const selection = textSelectionRef.current
    if (!selection) return
    pendingContextSelectionRef.current = null
    const currentSelection = resolveEditorSelection(selection)
    command(currentSelection)
    commitEditorSelection(currentSelection)
    textSelectionRef.current = null
    setTextSelection(null)
  }

  const setTextLink = (value: string) => {
    if (readOnly || disabled) return false
    const href = normalizeEditorLink(value)
    if (!href) return false
    runTextCommand((selection) => setSelectionLink(selection, href))
    return true
  }

  const getTextToolbarSelection = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (readOnly || disabled) return null
    const target = event.target as HTMLElement
    const editable = target.closest<HTMLElement>('[data-editor-input]')
    if (
      !editable ||
      editable.matches('textarea') ||
      editable.hasAttribute('data-table-cell-input')
    ) {
      return null
    }
    const currentSelection = getEditorSelection(model.editorRef.current)
    return (
      (currentSelection?.editable === editable ? currentSelection : null) ??
      selectEditorWordAtPoint(
        model.editorRef.current,
        event.clientX,
        event.clientY,
      )
    )
  }

  const showTextToolbar = (selection: EditorSelection) => {
    if (readOnly || disabled) return
    model.setInsertAfterId(null)
    model.setToolbarBlockId(null)
    model.setShortcutDrawerOpen(false)
    textSelectionRef.current = selection
    setTextSelection(selection)
  }

  const openTextToolbarOnRightMouseDown = (
    event: ReactMouseEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 2 || readOnly || disabled) return
    const selection = getTextToolbarSelection(event)
    if (!selection) return
    event.preventDefault()
    pendingContextSelectionRef.current = selection
    showTextToolbar(selection)
  }

  const openTextToolbarOnContextMenu = (
    event: ReactMouseEvent<HTMLDivElement>,
  ) => {
    if (readOnly || disabled) return
    const target = event.target as HTMLElement
    const editable = target.closest<HTMLElement>('[data-editor-input]')
    if (
      !editable ||
      editable.matches('textarea') ||
      editable.hasAttribute('data-table-cell-input')
    )
      return
    event.preventDefault()
    const selection = getTextToolbarSelection(event)
    const fallbackSelection = selection ?? pendingContextSelectionRef.current
    if (fallbackSelection) showTextToolbar(fallbackSelection)
    const { clientX, clientY } = event
    requestAnimationFrame(() => {
      const next =
        fallbackSelection ??
        selectEditorWordAtPoint(model.editorRef.current, clientX, clientY)
      pendingContextSelectionRef.current = null
      if (next) showTextToolbar(next)
    })
  }

  return {
    textSelection,
    textSelectionRef,
    dismissTextToolbar,
    runTextCommand,
    setTextLink,
    openTextToolbarOnRightMouseDown,
    openTextToolbarOnContextMenu,
  }
}
