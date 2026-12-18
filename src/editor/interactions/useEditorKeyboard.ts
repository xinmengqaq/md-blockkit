import type { KeyboardEvent, MutableRefObject } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { getPlainTextFromHtml, isBlockEmpty } from '@/model/blockModel'
import { mergeParagraphBlocks, removeBlock } from '@/model/commands'
import { isCaretNavigationKey } from '@/model/history'
import type { EditorBlock } from '@/model/types'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { ActionDispatch } from '../actions/types'
import { splitEditorAtCaret } from '../selection/selectionRange'
import { toggleInlineTag } from '../selection/inlineFormat'
import type { EditorSelection } from '../selection/selectionRange'

const selectableBoundaryObjectTypes = new Set([
  'image',
  'table',
  'details',
  'divider',
])

const isSelectableBoundaryObject = (block: EditorBlock) =>
  selectableBoundaryObjectTypes.has(block.type)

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
  onSaveShortcut?: () => void,
  dispatchAction?: ActionDispatch,
) => {
  const blockKeyDown =
    (block: EditorBlock, targetModel: Pick<BlockEditorModel, 'splitTextBlock'> = model) =>
    (event: KeyboardEvent<HTMLElement>) => {
      if (readOnly || disabled) return
      if (isComposingKeyboardEvent(event.nativeEvent)) return
      const modifier = event.ctrlKey || event.metaKey
      if (modifier && !event.altKey && textSelectionRef.current) {
        const key = event.key.toLowerCase()
        const format =
          key === 'b'
            ? 'strong'
            : key === 'i'
              ? 'em'
              : key === 'u'
                ? 'u'
                : key === 'x' && event.shiftKey
                  ? 'del'
                  : null
        if (format) {
          event.preventDefault()
          runTextCommand((selection) => toggleInlineTag(selection, format))
          return
        }
        if (key === 'k') {
          event.preventDefault()
          setTextLink()
          return
        }
      }
      if (
        !readOnly &&
        event.key === 'Enter' &&
        !event.nativeEvent.isComposing &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        (block.type === 'paragraph' ||
          block.type === 'heading' ||
          block.type === 'quote')
      ) {
        const split = splitEditorAtCaret(event.currentTarget)
        if (!split) return
        event.preventDefault()
        targetModel.splitTextBlock(block.id, split.beforeHtml, split.afterHtml)
      }
    }

  const editorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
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
    if (event.key === 'Escape' && model.shortcutDrawerOpen) {
      event.preventDefault()
      model.setShortcutDrawerOpen(false)
      return
    }
    const target = event.target as HTMLElement
    if (target.closest('.block-editor') !== model.editorRef.current) return
    const summary = target.closest('[data-details-summary-input]')
    const editorInput = target.closest<HTMLElement>('[data-editor-input]')
    if (
      model.selectedBlockIds.length &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.shiftKey &&
      (event.key === 'Delete' ||
        (event.key === 'Backspace' && editorInput !== null))
    ) {
      event.preventDefault()
      model.deleteSelectedBlocks()
      return
    }
    const modifier = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (
      (editorInput || summary || target.closest('.block-editor__code-textarea')) &&
      modifier &&
      key === 's' &&
      !event.altKey &&
      !event.shiftKey &&
      onSaveShortcut
    ) {
      event.preventDefault()
      onSaveShortcut?.()
      return
    }
    if ((editorInput || summary) && modifier && !event.altKey && key === 'z') {
      event.preventDefault()
      model.applyHistory(event.shiftKey ? 'redo' : 'undo')
      return
    }
    if (
      (editorInput || summary) &&
      modifier &&
      !event.altKey &&
      key === 'y' &&
      !event.shiftKey
    ) {
      event.preventDefault()
      model.applyHistory('redo')
      return
    }
    const blockId =
      target.closest<HTMLElement>('[data-block-id]')?.dataset.blockId
    if (!blockId) return
    if (!editorInput) return
    if (
      (event.key === 'Backspace' || event.key === 'Delete') &&
      !modifier &&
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
        model.focusBlock(current[index - 1].id)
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
    if (
      event.altKey &&
      !modifier &&
      (event.key === 'ArrowUp' || event.key === 'ArrowDown')
    ) {
      event.preventDefault()
      if (dispatchAction) {
        void dispatchAction(
          event.key === 'ArrowUp' ? 'block:move-up' : 'block:move-down',
          { scope: 'block', blockId },
        )
      }
    }
  }

  return { blockKeyDown, editorKeyDown }
}
