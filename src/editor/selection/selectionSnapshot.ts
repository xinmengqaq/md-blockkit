import {
  closestWithin,
  editorSelectionFromRange,
} from './selectionRange'
import { getInlineFormatState, type InlineFormatState } from './inlineFormat'
import {
  findBlockPath,
  getBlockAtPath,
  readTextAtPath,
  type BlockTextLocation,
} from '@/model/commands/textEdit'
import type { BlockType, EditorBlock } from '@/model/types'

const EDITABLE_SELECTOR = '[data-editor-input], [data-details-summary-input]'

const NO_FORMATS: InlineFormatState = {
  strong: false,
  em: false,
  u: false,
  del: false,
  code: false,
  link: false,
}

export type EditableElementLocation = {
  blockId: string
  blockType: BlockType
  path: number[]
  target: BlockTextLocation
}

export type EditableSelectionSnapshot = {
  blockId: string
  blockType: BlockType
  path: number[]
  target: BlockTextLocation
  editable: boolean
  selection: {
    start: number
    end: number
    collapsed: boolean
    atBlockEnd: boolean
    textBefore: string
    selectedText: string
    textAfter: string
  }
  formats: InlineFormatState
  element: HTMLElement
  range: Range | null
  domRangeKey: string
}

export type SelectionReadResult =
  | { status: 'inside'; snapshot: EditableSelectionSnapshot }
  | { status: 'inside-no-target' }
  | { status: 'outside' }
  | { status: 'none' }

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const within = <T extends Element>(
  editor: HTMLElement,
  node: T | null,
): T | null => (node && editor.contains(node) ? node : null)

const locateBlockId = (editor: HTMLElement, element: HTMLElement) => {
  if (element.closest('[data-details-summary-input]')) {
    const details = within(
      editor,
      element.closest<HTMLElement>('[data-details-block-id]'),
    )
    if (details?.dataset.detailsBlockId) return details.dataset.detailsBlockId
  }

  const inner = within(
    editor,
    element.closest<HTMLElement>('[data-details-inner-id]'),
  )
  if (inner?.dataset.detailsInnerId) return inner.dataset.detailsInnerId

  const block = within(
    editor,
    element.closest<HTMLElement>('[data-block-id]'),
  )
  if (block?.dataset.blockId) return block.dataset.blockId

  const details = within(
    editor,
    element.closest<HTMLElement>('[data-details-block-id]'),
  )
  return details?.dataset.detailsBlockId ?? null
}

const locateTarget = (
  editor: HTMLElement,
  element: HTMLElement,
): BlockTextLocation | null => {
  if (within(editor, element.closest('[data-details-summary-input]'))) {
    return { kind: 'details-summary' }
  }
  const item = within(
    editor,
    element.closest<HTMLElement>('[data-list-item-id]'),
  )
  const itemId = item?.dataset.listItemId
  if (itemId) return { kind: 'list-item', itemId }

  const cell = within(
    editor,
    element.closest<HTMLElement>('[data-table-cell-id]'),
  )
  const cellId = cell?.dataset.tableCellId
  if (cellId) return { kind: 'table-cell', cellId }

  return { kind: 'block' }
}

export const locateEditableElement = (
  editor: HTMLElement | null,
  element: HTMLElement,
  blocks: readonly EditorBlock[],
): EditableElementLocation | null => {
  if (!editor || !editor.contains(element)) return null
  const blockId = locateBlockId(editor, element)
  if (!blockId) return null
  const path = findBlockPath(blocks, blockId)
  if (!path) return null
  const block = getBlockAtPath(blocks, path)
  if (!block || block.type === 'extension') return null
  const target = locateTarget(editor, element)
  if (!target) return null
  if (readTextAtPath(blocks, path, target) === null) return null
  return { blockId, blockType: block.type, path, target }
}

const isEditableElement = (element: HTMLElement) => {
  if (element instanceof HTMLTextAreaElement) {
    return !element.disabled && !element.readOnly
  }
  return element.getAttribute('contenteditable') !== 'false'
}

// 文本偏移相同的边界（<br>、<img>、空内联前后）需要靠 DOM 路径区分
const nodePathFrom = (root: HTMLElement, node: Node): string => {
  const parts: string[] = []
  let current: Node | null = node
  while (current && current !== root) {
    const parent: Node | null = current.parentNode
    if (!parent) return 'outside'
    const index = Array.prototype.indexOf.call(parent.childNodes, current)
    parts.push(`${index}${current.nodeType === Node.TEXT_NODE ? 't' : 'e'}`)
    current = parent
  }
  return current === root ? parts.reverse().join('/') : 'outside'
}

const buildDomRangeKey = (editable: HTMLElement, range: Range): string => {
  const start = `${nodePathFrom(editable, range.startContainer)}:${range.startOffset}`
  const end = `${nodePathFrom(editable, range.endContainer)}:${range.endOffset}`
  return `${start}>${end}`
}

const snapshotFromCodeTextarea = (
  active: HTMLTextAreaElement,
  location: EditableElementLocation,
): EditableSelectionSnapshot => {
  const value = active.value
  const length = value.length
  const start = clamp(active.selectionStart ?? 0, 0, length)
  const end = clamp(Math.max(start, active.selectionEnd ?? start), 0, length)
  return {
    ...location,
    editable: isEditableElement(active),
    element: active,
    range: null,
    domRangeKey: '',
    selection: {
      start,
      end,
      collapsed: start === end,
      atBlockEnd: end === length,
      textBefore: value.slice(0, start),
      selectedText: value.slice(start, end),
      textAfter: value.slice(end),
    },
    formats: { ...NO_FORMATS },
  }
}

export const readSelectionSnapshot = (
  editor: HTMLElement | null,
  blocks: readonly EditorBlock[],
): SelectionReadResult => {
  if (!editor) return { status: 'none' }
  const active = document.activeElement

  if (
    active instanceof HTMLTextAreaElement &&
    active.matches('.block-editor__code-textarea')
  ) {
    if (!editor.contains(active)) return { status: 'outside' }
    const location = locateEditableElement(editor, active, blocks)
    if (!location || location.blockType !== 'code') {
      return { status: 'inside-no-target' }
    }
    return {
      status: 'inside',
      snapshot: snapshotFromCodeTextarea(active, location),
    }
  }

  if (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement
  ) {
    return editor.contains(active)
      ? { status: 'inside-no-target' }
      : { status: 'outside' }
  }

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return { status: 'none' }
  const range = selection.getRangeAt(0)
  const startInside = editor.contains(range.startContainer)
  const endInside = editor.contains(range.endContainer)
  if (!startInside && !endInside) return { status: 'outside' }
  if (!startInside || !endInside) return { status: 'inside-no-target' }

  const startEditable = closestWithin(
    range.startContainer,
    EDITABLE_SELECTOR,
    editor,
  )
  const endEditable = closestWithin(range.endContainer, EDITABLE_SELECTOR, editor)
  if (!startEditable || startEditable !== endEditable) {
    return { status: 'inside-no-target' }
  }
  const location = locateEditableElement(editor, startEditable, blocks)
  if (!location) return { status: 'inside-no-target' }

  const resolved = editorSelectionFromRange(startEditable, range)
  const text = startEditable.textContent ?? ''
  const length = text.length
  const start = clamp(resolved.start, 0, length)
  const end = clamp(Math.max(start, resolved.end), 0, length)
  const collapsed = resolved.range.collapsed
  const editableSelection = {
    editable: startEditable,
    range: resolved.range,
    start,
    end,
  }
  return {
    status: 'inside',
    snapshot: {
      ...location,
      editable: isEditableElement(startEditable),
      element: startEditable,
      range: resolved.range,
      domRangeKey: buildDomRangeKey(startEditable, resolved.range),
      selection: {
        start,
        end,
        collapsed,
        atBlockEnd: end === length,
        textBefore: text.slice(0, start),
        selectedText: text.slice(start, end),
        textAfter: text.slice(end),
      },
      formats: getInlineFormatState(editableSelection),
    },
  }
}
