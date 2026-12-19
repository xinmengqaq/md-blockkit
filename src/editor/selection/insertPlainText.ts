import { plainTextToInlineHtml } from '@/html/plainText'
import type { EditorBlock } from '@/model/types'
import { inlineFormatSelector, pruneEmptyInlineElements } from './inlineFormat'
import type { EditableSelectionSnapshot } from './selectionSnapshot'

const supportsBlockType = (
  blockType: EditorBlock['type'],
  target: EditableSelectionSnapshot['target'],
) => {
  switch (target.kind) {
    case 'block':
      return (
        blockType === 'paragraph' ||
        blockType === 'heading' ||
        blockType === 'quote'
      )
    case 'list-item':
      return (
        blockType === 'unordered-list' ||
        blockType === 'ordered-list' ||
        blockType === 'task-list'
      )
    case 'table-cell':
      return blockType === 'table'
    case 'details-summary':
      return blockType === 'details'
  }
}

const isInlineFormatElement = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement && node.matches(inlineFormatSelector)

const isPointAfterRangeStart = (range: Range, node: Node, offset: number) => {
  const probe = range.cloneRange()
  probe.setEnd(node, offset)
  return !probe.collapsed
}

const isPointBeforeRangeEnd = (range: Range, node: Node, offset: number) => {
  const probe = range.cloneRange()
  probe.setStart(node, offset)
  return !probe.collapsed
}

const snapWholeInlineSelection = (
  range: Range,
  startContainer: Node,
  startOffset: number,
  endContainer: Node,
  endOffset: number,
) => {
  if (startContainer !== endContainer) return
  if (!(startContainer instanceof Element)) return
  if (startOffset >= endOffset) return
  const selected = Array.from(startContainer.childNodes).slice(
    startOffset,
    endOffset,
  )
  if (selected.length !== 1) return
  const inline = selected[0]
  if (!isInlineFormatElement(inline)) return
  range.setStart(inline, 0)
  range.setEnd(inline, inline.childNodes.length)
}

const normalizeInlineBoundaries = (range: Range, editable: HTMLElement) => {
  if (range.collapsed) return
  const startContainer = range.startContainer
  const startOffset = range.startOffset
  const endContainer = range.endContainer
  const endOffset = range.endOffset

  snapWholeInlineSelection(
    range,
    startContainer,
    startOffset,
    endContainer,
    endOffset,
  )

  if (
    endContainer instanceof Element &&
    endOffset > 0 &&
    editable.contains(endContainer)
  ) {
    const previous = endContainer.childNodes[endOffset - 1]
    if (
      isInlineFormatElement(previous) &&
      previous !== editable &&
      previous.contains(startContainer)
    ) {
      const end = previous.childNodes.length
      if (isPointAfterRangeStart(range, previous, end)) {
        range.setEnd(previous, end)
      }
    }
  }

  if (
    startContainer instanceof Element &&
    startOffset < startContainer.childNodes.length &&
    editable.contains(startContainer)
  ) {
    const next = startContainer.childNodes[startOffset]
    if (
      isInlineFormatElement(next) &&
      next !== editable &&
      next.contains(endContainer)
    ) {
      if (isPointBeforeRangeEnd(range, next, 0)) {
        range.setStart(next, 0)
      }
    }
  }
}

export const insertPlainTextAtSelection = (
  snapshot: EditableSelectionSnapshot,
  text: string,
): string | null => {
  if (!snapshot.editable) return null
  if (!supportsBlockType(snapshot.blockType, snapshot.target)) return null
  const { element: editable } = snapshot
  if (!snapshot.range || !editable.isConnected) return null
  const sourceRange = snapshot.range
  if (
    !editable.contains(sourceRange.startContainer) ||
    !editable.contains(sourceRange.endContainer)
  ) {
    return null
  }
  const range = sourceRange.cloneRange()
  normalizeInlineBoundaries(range, editable)
  const fragment = range.createContextualFragment(plainTextToInlineHtml(text))
  if (!fragment.childNodes.length) return null
  const lastNode = fragment.lastChild
  range.deleteContents()
  range.insertNode(fragment)
  pruneEmptyInlineElements(editable)
  const caret = document.createRange()
  if (lastNode) {
    caret.setStartAfter(lastNode)
  } else {
    caret.setStart(range.startContainer, range.startOffset)
  }
  caret.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(caret)
  return editable.innerHTML
}
