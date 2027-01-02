import type { KeyboardEvent, MutableRefObject } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { getPlainTextFromHtml, isBlockEmpty } from '@/model/blockModel'
import { mergeParagraphBlocks, removeBlock } from '@/model/commands'
import { isCaretNavigationKey } from '@/model/history'
import type { EditorBlock } from '@/model/types'
import type { EditorKeymap } from '../keymap/resolve'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { ActionDispatch } from '../actions/types'
import {
  getEditorSelection,
  splitEditorAtCaret,
} from '../selection/selectionRange'
import { toggleInlineTag } from '../selection/inlineFormat'
import type { EditorSelection } from '../selection/selectionRange'

const selectableBoundaryObjectTypes = new Set([
  'image',
  'table',
  'details',
  'extension',
  'divider',
])

const isSelectableBoundaryObject = (block: EditorBlock) =>
  selectableBoundaryObjectTypes.has(block.type)

const richTextBlockTypes = new Set([
  'paragraph',
  'heading',
  'quote',
  'unordered-list',
  'ordered-list',
  'task-list',
  'table',
])

const isRichTextBlock = (block: EditorBlock) =>
  richTextBlockTypes.has(block.type)

const formatShortcuts = [
  ['format:bold', 'strong'],
  ['format:italic', 'em'],
  ['format:underline', 'u'],
  ['format:strikethrough', 'del'],
] as const

const insertLineBreakAtSelection = (editable: HTMLElement) => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return false
  const range = selection.getRangeAt(0)
  if (
    !editable.contains(range.startContainer) ||
    !editable.contains(range.endContainer)
  ) {
    return false
  }
  const lineBreakRange = range.cloneRange()
  lineBreakRange.deleteContents()
  const lineBreak = document.createElement('br')
  lineBreakRange.insertNode(lineBreak)
  const caret = document.createRange()
  caret.setStartAfter(lineBreak)
  caret.collapse(true)
  selection.removeAllRanges()
  selection.addRange(caret)
  const inputEvent =
    typeof InputEvent === 'function'
      ? new InputEvent('input', {
          bubbles: true,
          inputType: 'insertLineBreak',
          data: '\n',
        })
      : new Event('input', { bubbles: true })
  editable.dispatchEvent(inputEvent)
  return true
}

const getCaretTextOffset = (editable: HTMLElement, range: Range) => {
  const before = range.cloneRange()
  before.selectNodeContents(editable)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().length
}

export const createEditorKeyboardHandlers = (
  model: BlockEditorModel,
  readOnly: boolean,
  disabled: boolean,
  textSelectionRef: MutableRefObject<EditorSelection | null>,
  runTextCommand: (command: (selection: EditorSelection) => void) => void,
  setTextLink: () => void,
  keymap: EditorKeymap,
  onSaveShortcut?: () => void,
  dispatchAction?: ActionDispatch,
  overlayControls?: {
    isOpen: () => boolean
    isContextMenuOpen?: () => boolean
    dismiss: (options?: { restoreFocus?: boolean }) => void
  },
) => {
  const blockKeyDown =
    (block: EditorBlock, targetModel: Pick<BlockEditorModel, 'splitTextBlock'> = model) =>
    (event: KeyboardEvent<HTMLElement>) => {
      if (readOnly || disabled) return
      if (event.defaultPrevented) return
      if (isComposingKeyboardEvent(event.nativeEvent)) return
      const splittable =
        block.type === 'paragraph' ||
        block.type === 'heading' ||
        block.type === 'quote'
      const liveSelection = getEditorSelection(model.editorRef.current)
      textSelectionRef.current = liveSelection
      const hasTextSelection = Boolean(liveSelection)
      if (hasTextSelection) {
        for (const [commandId, format] of formatShortcuts) {
          if (!keymap.matchesExplicit(commandId, event)) continue
          event.preventDefault()
          runTextCommand((selection) => toggleInlineTag(selection, format))
          return
        }
        if (keymap.matchesExplicit('format:link', event)) {
          event.preventDefault()
          setTextLink()
          return
        }
      }
      if (
        isRichTextBlock(block) &&
        keymap.matchesExplicit('block:line-break', event)
      ) {
        event.preventDefault()
        insertLineBreakAtSelection(event.currentTarget)
        return
      }
      if (splittable && keymap.matchesExplicit('block:split', event)) {
        const split = splitEditorAtCaret(event.currentTarget)
        if (!split) return
        event.preventDefault()
        targetModel.splitTextBlock(block.id, split.beforeHtml, split.afterHtml)
        return
      }
      if (hasTextSelection) {
        for (const [commandId, format] of formatShortcuts) {
          if (!keymap.matches(commandId, event)) continue
          event.preventDefault()
          runTextCommand((selection) => toggleInlineTag(selection, format))
          return
        }
        if (keymap.matches('format:link', event)) {
          event.preventDefault()
          setTextLink()
          return
        }
      }
      if (isRichTextBlock(block)) {
        if (keymap.matches('block:line-break', event)) {
          event.preventDefault()
          insertLineBreakAtSelection(event.currentTarget)
          return
        }
        if (keymap.matchesDefault('block:line-break', event)) {
          event.preventDefault()
          return
        }
      }
      if (splittable && keymap.matches('block:split', event)) {
        const split = splitEditorAtCaret(event.currentTarget)
        if (!split) return
        event.preventDefault()
        targetModel.splitTextBlock(block.id, split.beforeHtml, split.afterHtml)
        return
      }
    }

  const rootKeyContext = (event: { target: EventTarget | null }) => {
    const target =
      event.target instanceof HTMLElement ? event.target : null
    if (!target || target.closest('.block-editor') !== model.editorRef.current) {
      return null
    }
    return {
      target,
      summary: target.closest('[data-details-summary-input]'),
      editorInput: target.closest<HTMLElement>('[data-editor-input]'),
      codeTextarea: target.closest('.block-editor__code-textarea'),
      blockId:
        target.closest<HTMLElement>('[data-block-id]')?.dataset.blockId,
    }
  }

  const shouldYieldToSurfaceKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    contextMenuOpen: boolean,
  ) => {
    if (event.key === 'Escape') {
      if (contextMenuOpen) return true
      if (model.moveState) return true
      const target = event.target instanceof Element ? event.target : null
      const blockId =
        target?.closest<HTMLElement>('[data-block-id]')?.dataset.blockId
      if (model.tailDraftId && blockId === model.tailDraftId) return true
      return model.selectedBlockIds.length > 0
    }
    return (
      Boolean(model.moveState) &&
      (event.key === 'Enter' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown')
    )
  }

  const editorKeyDownCapture = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) return
    if (readOnly || disabled) return
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    const consume = () => {
      event.preventDefault()
      event.stopPropagation()
    }
    if (
      overlayControls?.isOpen() &&
      keymap.matchesExplicit('editor:close-overlay', event)
    ) {
      consume()
      overlayControls.dismiss({ restoreFocus: true })
      return
    }
    if (
      shouldYieldToSurfaceKeyDown(
        event,
        overlayControls?.isContextMenuOpen?.() ?? false,
      )
    ) {
      return
    }
    const context = rootKeyContext(event)
    if (!context) return
    const { editorInput, summary, codeTextarea, blockId } = context
    if (editorInput && !editorInput.closest('[data-table-cell-input]')) {
      const blocks = model.blocksRef.current
      if (keymap.matches('editor:select-all', event)) {
        consume()
        window.getSelection()?.removeAllRanges()
        model.selectBlocks(blocks.map(block => block.id))
        return
      }
      const start = keymap.matches('editor:start', event)
      if (start || keymap.matches('editor:end', event)) {
        consume()
        model.clearBlockSelection()
        const edge = start ? blocks[0] : blocks.at(-1)
        if (edge) model.focusBlock(edge.id, start ? 'start' : 'end')
        return
      }
    }
    if (
      model.selectedBlockIds.length &&
      keymap.matchesExplicit('block:delete-selected', event)
    ) {
      const deleteKey = keymap.matchedKey('block:delete-selected', event)
      if (deleteKey !== null && (deleteKey !== 'Backspace' || editorInput)) {
        consume()
        model.deleteSelectedBlocks()
        return
      }
    }
    if (
      (editorInput || summary || codeTextarea) &&
      onSaveShortcut &&
      keymap.matchesExplicit('editor:save', event)
    ) {
      consume()
      onSaveShortcut()
      return
    }
    if (editorInput || summary) {
      if (keymap.matchesExplicit('editor:undo', event)) {
        consume()
        model.applyHistory('undo')
        return
      }
      if (keymap.matchesExplicit('editor:redo', event)) {
        consume()
        model.applyHistory('redo')
        return
      }
    }
    if (
      blockId &&
      editorInput &&
      keymap.matchesExplicit('block:move', event)
    ) {
      const moveKeyIndex = keymap.matchIndex('block:move', event)
      if (moveKeyIndex >= 0) {
        consume()
        if (dispatchAction) {
          void dispatchAction(
            moveKeyIndex === 0 ? 'block:move-up' : 'block:move-down',
            { scope: 'block', blockId },
          )
        }
        return
      }
    }
  }

  const editorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return
    if (readOnly || disabled) return
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (
      !event.nativeEvent.isComposing &&
      (isCaretNavigationKey(event.key) ||
        ((event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          event.key.toLowerCase() === 'a'))
    ) {
      model.breakHistoryGroup()
    }
    if (
      model.shortcutDrawerOpen &&
      keymap.matches('editor:close-overlay', event)
    ) {
      event.preventDefault()
      model.setShortcutDrawerOpen(false)
      return
    }
    const target = event.target as HTMLElement
    if (target.closest('.block-editor') !== model.editorRef.current) return
    const summary = target.closest('[data-details-summary-input]')
    const editorInput = target.closest<HTMLElement>('[data-editor-input]')
    if (model.selectedBlockIds.length) {
      const deleteKey = keymap.matchedKey('block:delete-selected', event)
      const shouldDelete =
        deleteKey !== null &&
        (deleteKey !== 'Backspace' || editorInput !== null)
      if (shouldDelete) {
        event.preventDefault()
        model.deleteSelectedBlocks()
        return
      }
    }
    if (
      (editorInput || summary || target.closest('.block-editor__code-textarea')) &&
      onSaveShortcut &&
      keymap.matches('editor:save', event)
    ) {
      event.preventDefault()
      onSaveShortcut()
      return
    }
    if (editorInput || summary) {
      if (keymap.matches('editor:undo', event)) {
        event.preventDefault()
        model.applyHistory('undo')
        return
      }
      if (keymap.matches('editor:redo', event)) {
        event.preventDefault()
        model.applyHistory('redo')
        return
      }
    }
    const blockId =
      target.closest<HTMLElement>('[data-block-id]')?.dataset.blockId
    if (!blockId) return
    if (!editorInput) return
    if (
      (event.key === 'Backspace' || event.key === 'Delete') &&
      !(event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      const current = model.blocksRef.current
      const index = current.findIndex((block) => block.id === blockId)
      const block = current[index]
      const selection = window.getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      const caretInsideInput = Boolean(
        selection?.isCollapsed &&
        range &&
        editorInput.contains(range.startContainer) &&
        editorInput.contains(range.endContainer),
      )
      const isEmptyTextBlock =
        block &&
        (block.type === 'paragraph' ||
          block.type === 'heading' ||
          block.type === 'quote') &&
        isBlockEmpty(block)
      if (
        event.key === 'Backspace' &&
        index > 0 &&
        caretInsideInput &&
        isEmptyTextBlock
      ) {
        event.preventDefault()
        model.commit(removeBlock(current, blockId))
        model.focusBlock(current[index - 1].id, 'end')
        return
      }
      if (
        caretInsideInput &&
        range &&
        selection?.rangeCount === 1 &&
        block?.type === 'paragraph'
      ) {
        const offset = getCaretTextOffset(editorInput, range)
        const length = (editorInput.textContent ?? '').length
        if (event.key === 'Backspace' && offset === 0 && index > 0) {
          const previous = current[index - 1]
          if (previous.type === 'paragraph') {
            const joinOffset = getPlainTextFromHtml(previous.html).length
            const next = mergeParagraphBlocks(current, previous.id, block.id)
            if (next !== current) {
              event.preventDefault()
              model.commit(next)
              model.focusBlock(previous.id, { offset: joinOffset })
            }
            return
          }
          if (isSelectableBoundaryObject(previous)) {
            event.preventDefault()
            model.clearBlockSelection()
            model.selectBlock(previous.id, 'toggle')
          }
          return
        }
        if (
          event.key === 'Delete' &&
          offset === length &&
          index < current.length - 1
        ) {
          const nextBlock = current[index + 1]
          if (nextBlock.type === 'paragraph') {
            const joinOffset = getPlainTextFromHtml(block.html).length
            const next = mergeParagraphBlocks(current, block.id, nextBlock.id)
            if (next !== current) {
              event.preventDefault()
              model.commit(next)
              model.focusBlock(block.id, { offset: joinOffset })
            }
            return
          }
          if (isSelectableBoundaryObject(nextBlock)) {
            event.preventDefault()
            model.clearBlockSelection()
            model.selectBlock(nextBlock.id, 'toggle')
          }
        }
      }
    }
    const moveKeyIndex = keymap.matchIndex('block:move', event)
    if (moveKeyIndex >= 0) {
      event.preventDefault()
      if (dispatchAction) {
        void dispatchAction(
          moveKeyIndex === 0 ? 'block:move-up' : 'block:move-down',
          { scope: 'block', blockId },
        )
      }
    }
  }

  return { blockKeyDown, editorKeyDown, editorKeyDownCapture }
}
