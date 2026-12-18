import { text } from '@/text'
import { normalizeEditorLink } from '@/html/link'
import {
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getEditorSelection,
  resolveEditorSelection,
  editorSelectionFromRange,
  type EditorSelection,
} from '../selection/selectionRange'
import { isPointInsideTextSelection } from '../selection/contextMenuHit'
import {
  clearSelectionFormatting,
  getInlineFormatState,
  removeSelectionLink,
  setSelectionLink,
  setSelectionStyle,
  toggleInlineTag,
  type InlineFormatState,
  type InlineFormatTag,
} from '../selection/inlineFormat'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { getClipboardPaste, readClipboardSource } from './clipboard'
import {
  deleteSelectionContents,
  getSelectionClipboardPayload,
  readTextFromClipboard,
  replaceSelectionWithPlainText,
  writeTextToClipboard,
} from './textClipboard'
import { insertBlocksAfter, replaceSelectedBlocks } from './usePasteBlocks'

export type TextContextMenuState = {
  kind: 'text'
  x: number
  y: number
  selection: EditorSelection
  formats: InlineFormatState
  returnFocus: HTMLElement | null
}

export type BlockContextMenuState =
  | {
      kind: 'block'
      x: number
      y: number
      blockId: string
      returnFocus: HTMLElement | null
    }
  | {
      kind: 'selection'
      x: number
      y: number
      returnFocus: HTMLElement | null
    }

export type EditorContextMenuState = TextContextMenuState | BlockContextMenuState

export type DismissContextMenuOptions = {
  keepSelection?: boolean
  restoreFocus?: boolean
}

type EditorContextMenusOptions = {
  model: BlockEditorModel
  readOnly: boolean
  onRequestLink?: import('../types').DocumentEditorProps['onRequestLink']
  disabled: boolean
  copySelectedBlocks: () => void | Promise<void>
  cutSelectedBlocks: () => void | Promise<void>
}

const contextMenuInteractiveSelector = [
  '.block-editor__context-menu',
  '.block-editor__block-menu',
  '.block-editor__block-toolbar',
  '.block-editor__block-handle',
  '.block-editor__insert-menu',
  '.block-editor__insert-button',
  '.block-editor__selection-toolbar',
  '.block-editor__image-toolbar',
  '.block-editor__table-menu',
  '.block-editor__utility-bar',
  '.block-editor__shortcut-drawer',
].join(', ')

const codeNativeContextMenuSelector = [
  '.block-editor__code-viewport',
  '.block-editor__code-input',
  '.block-editor__code-highlight',
  '.block-editor__code-textarea',
].join(', ')

const findBlockElement = (editor: HTMLElement, blockId: string) =>
  Array.from(editor.querySelectorAll<HTMLElement>('[data-block-id]')).find(
    (element) => element.dataset.blockId === blockId,
  )

const resolveBlockReturnFocus = (
  editor: HTMLElement,
  blockId: string,
  target: Element,
): HTMLElement | null => {
  const active = document.activeElement
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    editor.contains(active)
  ) {
    return active
  }
  const block =
    findBlockElement(editor, blockId) ??
    target.closest<HTMLElement>('[data-block-id]')
  const focusable = block?.querySelector<HTMLElement>(
    '[data-editor-input], .block-editor__code-textarea, [data-block-focus-target], button',
  )
  return focusable ?? block ?? null
}

export const useEditorContextMenus = ({
  onRequestLink,
  model,
  readOnly,
  disabled,
  copySelectedBlocks,
  cutSelectedBlocks,
}: EditorContextMenusOptions) => {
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

  const handleContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (readOnly || disabled) return
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest(contextMenuInteractiveSelector)) return
      if (target.closest(codeNativeContextMenuSelector)) {
        if (contextMenuRef.current) dismissContextMenu()
        return
      }
      const editor = model.editorRef.current
      if (!editor || !editor.contains(target)) return

      // 表格单元格里的非折叠文字选区与普通段落一致：右键落在选区内先打开文字菜单。
      const selection = getEditorSelection(editor)
      if (
        selection &&
        isPointInsideTextSelection(
          selection,
          event.clientX,
          event.clientY,
          target,
        )
      ) {
        event.preventDefault()
        model.closeInsertMenu(false)
        model.setToolbarBlockId(null)
        model.setShortcutDrawerOpen(false)
        if (model.selectedBlockIds.length) model.clearBlockSelection()
        showTextMenu(selection, event.clientX, event.clientY)
        return
      }

      if (
        target.closest(
          '.block-editor__table td, .block-editor__table th, [data-table-cell-input]',
        )
      ) {
        if (contextMenuRef.current) dismissContextMenu()
        return
      }
      const blockElement = target.closest<HTMLElement>('[data-block-id]')
      const blockId = blockElement?.dataset.blockId
      if (
        !blockId ||
        !model.blocksRef.current.some((block) => block.id === blockId)
      ) {
        if (selection) clearBrowserSelection()
        return
      }

      event.preventDefault()
      model.closeInsertMenu(false)
      model.setToolbarBlockId(null)
      model.setShortcutDrawerOpen(false)
      if (selection) clearBrowserSelection()

      const returnFocus = resolveBlockReturnFocus(editor, blockId, target)
      const selectedIds = model.selectedBlockIds
      if (selectedIds.length > 1 && selectedIds.includes(blockId)) {
        updateContextMenu({
          kind: 'selection',
          x: event.clientX,
          y: event.clientY,
          returnFocus,
        })
        return
      }
      if (!(selectedIds.length === 1 && selectedIds.includes(blockId))) {
        model.selectBlocks([blockId], blockId)
      }
      updateContextMenu({
        kind: 'block',
        x: event.clientX,
        y: event.clientY,
        blockId,
        returnFocus,
      })
    },
    [
      clearBrowserSelection,
      disabled,
      dismissContextMenu,
      model,
      readOnly,
      showTextMenu,
      updateContextMenu,
    ],
  )

  const applyTextCommand = useCallback(
    (
      selection: EditorSelection,
      command: (current: EditorSelection) => void,
      options: { keepMenu?: boolean; focusEditable?: boolean } = {},
    ): EditorSelection => {
      const activeBefore = document.activeElement
      const resolved = resolveEditorSelection(selection)
      const beforeHtml = resolved.editable.innerHTML
      command(resolved)
      const nextSelection = editorSelectionFromRange(
        resolved.editable,
        resolved.range,
      )
      if (resolved.editable.innerHTML !== beforeHtml) {
        resolved.editable.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const browserSelection = window.getSelection()
      browserSelection?.removeAllRanges()
      browserSelection?.addRange(nextSelection.range)
      textSelectionRef.current = nextSelection
      if (options.focusEditable) restoreTextSelection(nextSelection)
      if (
        options.keepMenu &&
        activeBefore instanceof HTMLElement &&
        activeBefore.isConnected &&
        activeBefore.closest('[role="menu"]')
      ) {
        activeBefore.focus({ preventScroll: true })
      }
      if (options.keepMenu) {
        const current = contextMenuRef.current
        if (current?.kind === 'text') {
          updateContextMenu({
            ...current,
            selection: nextSelection,
            formats: getInlineFormatState(nextSelection),
          })
        }
      }
      return nextSelection
    },
    [restoreTextSelection, updateContextMenu],
  )

  const getLiveTextSelection = useCallback(() => {
    const current = contextMenuRef.current
    if (current?.kind === 'text') return current.selection
    return getEditorSelection(model.editorRef.current) ?? textSelectionRef.current
  }, [model])

  const runTextCommand = useCallback(
    (command: (selection: EditorSelection) => void) => {
      if (readOnly || disabled) return
      const current = contextMenuRef.current
      const selection = getLiveTextSelection()
      if (!selection) return
      applyTextCommand(selection, command, {
        keepMenu: current?.kind === 'text',
        focusEditable: current?.kind !== 'text',
      })
    },
    [applyTextCommand, disabled, getLiveTextSelection, readOnly],
  )

  const toggleTextFormat = useCallback(
    (format: InlineFormatTag) => {
      if (readOnly || disabled) return
      const current = contextMenuRef.current
      if (!current || current.kind !== 'text') return
      applyTextCommand(
        current.selection,
        (selection) => toggleInlineTag(selection, format),
        { keepMenu: true },
      )
    },
    [applyTextCommand, disabled, readOnly],
  )

  const closeAfterFormat = useCallback(
    (command: (selection: EditorSelection) => void) => {
      if (readOnly || disabled) return
      const current = contextMenuRef.current
      if (!current || current.kind !== 'text') return
      applyTextCommand(current.selection, command, { focusEditable: true })
      dismissContextMenu({ keepSelection: true })
    },
    [applyTextCommand, disabled, dismissContextMenu, readOnly],
  )

  const clearTextFormatting = useCallback(
    () => closeAfterFormat(clearSelectionFormatting),
    [closeAfterFormat],
  )

  const removeTextLink = useCallback(
    () => closeAfterFormat(removeSelectionLink),
    [closeAfterFormat],
  )

  const setTextStyle = useCallback(
    (property: 'color' | 'background-color', value: string) =>
      closeAfterFormat((selection) =>
        setSelectionStyle(selection, property, value),
      ),
    [closeAfterFormat],
  )

  const linkRequest = useRef(0)
  useEffect(() => () => { linkRequest.current++ }, [disabled, readOnly, model.documentRevision])

  const setTextLink = useCallback(
    async () => {
      if (readOnly || disabled) return
      const source = getLiveTextSelection()
      if (!source) return
      const selection = { ...source, range: source.range.cloneRange() }
      const { editable } = selection
      const html = editable.innerHTML
      const request = ++linkRequest.current
      const revision = model.getDocumentRevision()
      const current = contextMenuRef.current
      const valid = () => request === linkRequest.current && revision === model.getDocumentRevision() &&
        model.editorRef.current?.contains(editable) && editable.contentEditable !== 'false' && editable.innerHTML === html
      let value: string | null
      try {
        const result = onRequestLink ? onRequestLink() : window.prompt(text.textMenu.linkPrompt)
        value = typeof result === 'string' || result === null ? result : await result
      } catch {
        if (valid()) window.alert(text.textMenu.linkInvalid)
        return
      }
      if (!valid() || value === null) return
      const href = typeof value === 'string' && normalizeEditorLink(value)
      if (!href) {
        window.alert(text.textMenu.linkInvalid)
        return
      }
      applyTextCommand(
        selection,
        (resolved) => setSelectionLink(resolved, href),
        { focusEditable: true },
      )
      if (current?.kind === 'text') {
        dismissContextMenu({ keepSelection: true })
      }
    },
    [
      model, onRequestLink, applyTextCommand,
      disabled,
      dismissContextMenu,
      getLiveTextSelection,
      readOnly,
    ],
  )

  const copyTextSelection = useCallback(() => {
    if (readOnly || disabled) return
    const current = contextMenuRef.current
    if (!current || current.kind !== 'text') return
    const payload = getSelectionClipboardPayload(current.selection)
    dismissContextMenu({ keepSelection: true, restoreFocus: true })
    void writeTextToClipboard(payload)
  }, [disabled, dismissContextMenu, readOnly])

  const cutTextSelection = useCallback(() => {
    if (readOnly || disabled) return
    const current = contextMenuRef.current
    if (!current || current.kind !== 'text') return
    const selection = current.selection
    const payload = getSelectionClipboardPayload(selection)
    dismissContextMenu({ keepSelection: true, restoreFocus: true })
    void writeTextToClipboard(payload).then((ok) => {
      if (!ok || !selection.editable.isConnected) return
      deleteSelectionContents(selection)
      textSelectionRef.current = null
    })
  }, [disabled, dismissContextMenu, readOnly])

  const pasteTextSelection = useCallback(() => {
    if (readOnly || disabled) return
    const current = contextMenuRef.current
    if (!current || current.kind !== 'text') return
    const selection = current.selection
    dismissContextMenu({ keepSelection: true, restoreFocus: true })
    void readTextFromClipboard().then((text) => {
      if (!text || !selection.editable.isConnected) return
      replaceSelectionWithPlainText(selection, text)
      textSelectionRef.current = null
    })
  }, [disabled, dismissContextMenu, readOnly])

  const pasteBlocksFromClipboard = useCallback(
    async (blockId: string) => {
      if (readOnly || disabled) return false
      const source = await readClipboardSource()
      if (!source) return false
      const paste = getClipboardPaste(source)
      if (!paste.blocks.length) return false
      const selectedIds = model.selectedBlockIds
      if (selectedIds.length && selectedIds.includes(blockId)) {
        if (replaceSelectedBlocks(model, paste.blocks)) return true
      }
      return insertBlocksAfter(model, blockId, paste.blocks)
    },
    [disabled, model, readOnly],
  )

  return {
    contextMenu,
    contextMenuRef,
    isContextMenuOpen,
    dismissContextMenu,
    handleContextMenu,
    textSelectionRef,
    runTextCommand,
    toggleTextFormat,
    clearTextFormatting,
    setTextLink,
    removeTextLink,
    setTextStyle,
    copyTextSelection,
    cutTextSelection,
    pasteTextSelection,
    pasteBlocksFromClipboard,
    copySelectedBlocks,
    cutSelectedBlocks,
  }
}

export type EditorContextMenus = ReturnType<typeof useEditorContextMenus>
