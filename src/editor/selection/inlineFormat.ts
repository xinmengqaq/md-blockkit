import { sanitizeAuthorHtml } from '@/html/authorHtml'
import {
  closestWithin,
  elementFromNode,
  pointAtOffset,
  type EditorSelection,
} from './selectionRange'

export const inlineFormatSelector = 'strong,b,em,i,u,s,del,code,a,span'

export type InlineFormatTag = 'strong' | 'em' | 'u' | 'del' | 'code'

export type InlineFormatState = Record<InlineFormatTag, boolean> & {
  link: boolean
}

const inlineFormatAliases: Record<InlineFormatTag, string> = {
  strong: 'strong,b',
  em: 'em,i',
  u: 'u',
  del: 'del,s',
  code: 'code',
}

const unwrap = (element: HTMLElement) => {
  const parent = element.parentNode
  if (!parent) return
  while (element.firstChild) parent.insertBefore(element.firstChild, element)
  element.remove()
}

const unwrapAll = (root: ParentNode, selector: string) => {
  Array.from(root.querySelectorAll<HTMLElement>(selector))
    .reverse()
    .forEach(unwrap)
}

export const pruneEmptyInlineElements = (editable: HTMLElement) => {
  Array.from(editable.querySelectorAll<HTMLElement>(inlineFormatSelector))
    .reverse()
    .forEach((element) => {
      if (!element.textContent && element.childElementCount === 0) {
        element.remove()
      }
    })
}

type TextSegment = {
  node: Text
}

const getSelectedTextNodes = (selection: EditorSelection): TextSegment[] => {
  const { editable, start, end } = selection
  const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT)
  const nodes: TextSegment[] = []
  let offset = 0
  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const length = textNode.data.length
    if (length > 0) {
      const nodeStart = offset
      const nodeEnd = offset + length
      if (nodeEnd > start && nodeStart < end) {
        nodes.push({ node: textNode })
      }
      offset = nodeEnd
    }
    current = walker.nextNode()
  }
  return nodes
}

const hasFormatInSelection = (
  selection: EditorSelection,
  selector: string,
) =>
  getSelectedTextNodes(selection).some(({ node }) =>
    Boolean(closestWithin(node, selector, selection.editable)),
  )

const getCaretAnchor = (selection: EditorSelection): Node | null => {
  const { range, editable } = selection
  if (!range.collapsed) return null
  const { startContainer, startOffset } = range
  if (startContainer.nodeType === Node.TEXT_NODE) return startContainer
  if (!(startContainer instanceof Element)) return null
  if (startContainer !== editable) return startContainer
  const children = startContainer.childNodes
  if (startOffset > 0 && startOffset < children.length) return null
  const child = startOffset === 0 ? children[0] : children[children.length - 1]
  if (!child) return null
  return child.nodeType === Node.TEXT_NODE ? child : null
}

const isFormatActive = (
  selection: EditorSelection,
  selector: string,
  includeCaret = false,
) => {
  const textNodes = getSelectedTextNodes(selection)
  if (!textNodes.length) {
    if (!includeCaret || !selection.range.collapsed) return false
    const anchor = getCaretAnchor(selection)
    return anchor
      ? Boolean(closestWithin(anchor, selector, selection.editable))
      : false
  }
  return textNodes.every(({ node }) =>
    Boolean(closestWithin(node, selector, selection.editable)),
  )
}

const childIndex = (node: Node) =>
  Array.prototype.indexOf.call(node.parentNode?.childNodes ?? [], node)

type Boundary = {
  parent: Node
  index: number
}

const boundaryFromPoint = (
  editable: HTMLElement,
  point: {
    node: Node
    offset: number
  },
): Boundary => {
  const { node, offset } = point
  if (node.nodeType === Node.TEXT_NODE) {
    const textNode = node as Text
    const length = textNode.data.length
    const parent = textNode.parentNode
    if (!parent) return { parent: node, index: 0 }
    if (offset > 0 && offset < length) {
      const right = textNode.splitText(offset)
      return { parent, index: childIndex(right) }
    }
    return {
      parent,
      index: childIndex(textNode) + (offset >= length ? 1 : 0),
    }
  }
  const element = node as Element
  if (element === editable) return { parent: editable, index: offset }
  if (offset <= 0) return { parent: element, index: 0 }
  if (offset >= element.childNodes.length) {
    return {
      parent: element.parentNode ?? editable,
      index: childIndex(element) + 1,
    }
  }
  return { parent: element, index: offset }
}

const liftBoundaryToEditable = (
  editable: HTMLElement,
  boundary: Boundary,
): number => {
  let { parent, index } = boundary
  let guard = 0
  while (parent !== editable && guard < 1000) {
    guard += 1
    const container = parent as Element
    const grand = container.parentNode
    if (!grand) return index
    if (index <= 0) {
      parent = grand
      index = childIndex(container)
      continue
    }
    if (index >= container.childNodes.length) {
      parent = grand
      index = childIndex(container) + 1
      continue
    }
    const clone = container.cloneNode(false) as Element
    while (container.childNodes.length > index) {
      clone.appendChild(container.childNodes[index])
    }
    grand.insertBefore(clone, container.nextSibling)
    parent = grand
    index = childIndex(container) + 1
  }
  return Math.max(0, Math.min(index, editable.childNodes.length))
}

const isolateSelectionRange = (
  editable: HTMLElement,
  start: number,
  end: number,
) => {
  const startPoint = pointAtOffset(editable, start, 'start')
  const startIndex = liftBoundaryToEditable(
    editable,
    boundaryFromPoint(editable, startPoint),
  )
  const endPoint = pointAtOffset(editable, end, 'end')
  const endIndex = liftBoundaryToEditable(
    editable,
    boundaryFromPoint(editable, endPoint),
  )
  const range = document.createRange()
  if (endIndex <= startIndex) {
    range.setStart(editable, startIndex)
    range.collapse(true)
    return range
  }
  range.setStart(editable, startIndex)
  range.setEnd(editable, endIndex)
  return range
}

const updateSelectionRange = (selection: EditorSelection) => {
  const { editable, start, end } = selection
  const startPoint = pointAtOffset(editable, start, 'start')
  const range = document.createRange()
  if (start >= end) {
    range.setStart(startPoint.node, startPoint.offset)
    range.collapse(true)
  } else {
    const endPoint = pointAtOffset(editable, end, 'end')
    range.setStart(startPoint.node, startPoint.offset)
    range.setEnd(endPoint.node, endPoint.offset)
  }
  selection.range = range
  return range
}

const wrapSelection = (
  selection: EditorSelection,
  wrapper: HTMLElement,
) => {
  const range = isolateSelectionRange(
    selection.editable,
    selection.start,
    selection.end,
  )
  const fragment = range.extractContents()
  wrapper.appendChild(fragment)
  range.insertNode(wrapper)
  pruneEmptyInlineElements(selection.editable)
  updateSelectionRange(selection)
}

const removeFormatFromSelection = (
  selection: EditorSelection,
  selector: string,
) => {
  if (!hasFormatInSelection(selection, selector)) return false
  const range = isolateSelectionRange(
    selection.editable,
    selection.start,
    selection.end,
  )
  const fragment = range.extractContents()
  unwrapAll(fragment, selector)
  if (fragment.childNodes.length > 0) range.insertNode(fragment)
  pruneEmptyInlineElements(selection.editable)
  updateSelectionRange(selection)
  return true
}

export const getInlineFormatState = (
  selection: EditorSelection,
): InlineFormatState => ({
  strong: isFormatActive(selection, inlineFormatAliases.strong, true),
  em: isFormatActive(selection, inlineFormatAliases.em, true),
  u: isFormatActive(selection, inlineFormatAliases.u, true),
  del: isFormatActive(selection, inlineFormatAliases.del, true),
  code: isFormatActive(selection, inlineFormatAliases.code, true),
  link: isFormatActive(selection, 'a', true),
})

export const toggleInlineTag = (
  selection: EditorSelection,
  tagName: InlineFormatTag,
) => {
  const selector = inlineFormatAliases[tagName]
  if (isFormatActive(selection, selector)) {
    removeFormatFromSelection(selection, selector)
    return
  }
  // 部分选区已含同名标签时先拆掉旧标签，避免生成嵌套标签和空节点。
  if (hasFormatInSelection(selection, selector)) {
    removeFormatFromSelection(selection, selector)
  }
  wrapSelection(selection, document.createElement(tagName))
}

const removeLinksCoveringSelection = (selection: EditorSelection) => {
  const links = new Set<HTMLElement>()
  getSelectedTextNodes(selection).forEach(({ node }) => {
    let current = elementFromNode(node)
    while (current && current !== selection.editable) {
      if (current.matches('a')) links.add(current)
      current = current.parentElement
    }
  })
  if (!links.size) return false
  links.forEach(unwrap)
  pruneEmptyInlineElements(selection.editable)
  updateSelectionRange(selection)
  return true
}

export const setSelectionLink = (selection: EditorSelection, href: string) => {
  const link = document.createElement('a')
  link.setAttribute('href', href)
  // 重复设置链接时先移除选区覆盖的旧链接，避免嵌套或重复 <a>。
  removeLinksCoveringSelection(selection)
  wrapSelection(selection, link)
}

export const removeSelectionLink = (selection: EditorSelection) => {
  removeLinksCoveringSelection(selection)
}

const createSanitizedSpan = (
  property: 'color' | 'background-color',
  value: string,
) => {
  const clean = sanitizeAuthorHtml(`<span style="${property}:${value}"></span>`)
  const document = new DOMParser().parseFromString(clean, 'text/html')
  return document.body.firstElementChild as HTMLSpanElement | null
}

export const setSelectionStyle = (
  selection: EditorSelection,
  property: 'color' | 'background-color',
  value: string,
) => {
  const span = createSanitizedSpan(property, value)
  if (span) wrapSelection(selection, span)
}

export const clearSelectionFormatting = (selection: EditorSelection) => {
  const range = isolateSelectionRange(
    selection.editable,
    selection.start,
    selection.end,
  )
  const fragment = range.extractContents()
  unwrapAll(fragment, inlineFormatSelector)
  if (fragment.childNodes.length > 0) range.insertNode(fragment)
  pruneEmptyInlineElements(selection.editable)
  updateSelectionRange(selection)
}
