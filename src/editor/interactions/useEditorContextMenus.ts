import { inlineHtmlToMarkdown } from '@/html/inlineMarkdown'
import { text } from '@/text'
import { normalizeEditorLink } from '@/html/link'
import {
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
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
  type InlineFormatTag,
} from '../selection/inlineFormat'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { getClipboardPaste, readClipboardSource } from './clipboard'
import {
  codeNativeContextMenuSelector,
  contextMenuInteractiveSelector,
  resolveBlockReturnFocus,
} from './contextMenuTypes'
import {
  deleteSelectionContents,
  getSelectionClipboardPayload,
  readTextFromClipboard,
  replaceSelectionWithPlainText,
  writeTextToClipboard,
} from './textClipboard'
import { useContextMenuState } from './useContextMenuState'
import { insertBlocksAfter, replaceSelectedBlocks } from './usePasteBlocks'

export type {
  BlockContextMenuState,
  DismissContextMenuOptions,
  EditorContextMenuState,
  TextContextMenuState,
} from './contextMenuTypes'

type EditorContextMenusOptions = {
  model: BlockEditorModel
  readOnly: boolean
  onRequestLink?: import('../types').DocumentEditorProps['onRequestLink']
  disabled: boolean
  copySelectedBlocks: () => void | Promise<void>
  cutSelectedBlocks: () => void | Promise<void>
}

export const useEditorContextMenus = ({
  onRequestLink,
  model,
  readOnly,
  disabled,
  copySelectedBlocks,
  cutSelectedBlocks,
}: EditorContextMenusOptions) => {
  const {
    contextMenu,
    contextMenuRef,
    textSelectionRef,
    updateContextMenu,
    isContextMenuOpen,
    clearBrowserSelection,
    restoreTextSelection,
    dismissContextMenu,
    showTextMenu,
  } = useContextMenuState({ model, readOnly, disabled })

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
        model.closeSlashMenu()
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
      model.closeSlashMenu()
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

  const copyTextSelection = useCallback((format?: 'plain' | 'markdown') => {
    if (readOnly || disabled) return
    const current = contextMenuRef.current
    if (!current || current.kind !== 'text') return
    const payload = getSelectionClipboardPayload(current.selection)
    if (format) {
      const { range, editable } = resolveEditorSelection(current.selection)
      const wrapper = document.createElement('div')
      let fragment: Node = range.cloneContents()
      for (let node = range.commonAncestorContainer; node !== editable && node.parentNode; node = node.parentNode) {
        if (!(node instanceof HTMLElement)) continue
        const parent = node.cloneNode(false)
        parent.appendChild(fragment)
        fragment = parent
      }
      wrapper.append(fragment)
      wrapper.querySelectorAll('br').forEach(br => br.replaceWith('\n'))
      payload.text = format === 'markdown' ? inlineHtmlToMarkdown(wrapper.innerHTML) : wrapper.textContent ?? ''
      payload.html = ''
    }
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
      const paste = getClipboardPaste(source, model.extensionClipboard.current)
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
