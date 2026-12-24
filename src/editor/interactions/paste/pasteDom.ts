import { pointAtOffset } from '../../selection/selectionRange'

export const getRangeInEditable = (editable: HTMLElement) => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (
    !editable.contains(range.startContainer) ||
    !editable.contains(range.endContainer)
  ) {
    return null
  }
  return range
}

const fragmentToHtml = (fragment: DocumentFragment) => {
  const container = document.createElement('div')
  container.append(fragment)
  return container.innerHTML
}

export const htmlBeforeRange = (editable: HTMLElement, range: Range) => {
  const before = range.cloneRange()
  before.selectNodeContents(editable)
  before.setEnd(range.startContainer, range.startOffset)
  return fragmentToHtml(before.cloneContents())
}

export const htmlAfterRange = (editable: HTMLElement, range: Range) => {
  const after = range.cloneRange()
  after.selectNodeContents(editable)
  after.setStart(range.endContainer, range.endOffset)
  return fragmentToHtml(after.cloneContents())
}

const selectAfterNode = (editable: HTMLElement, node: Node) => {
  const before = document.createRange()
  before.selectNodeContents(editable)
  before.setEndAfter(node)
  const offset = before.toString().length
  const point = pointAtOffset(editable, offset)
  const range = document.createRange()
  range.setStart(point.node, point.offset)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

// 只替换可编辑区域内的一段内容；dispatch 一次 input，交给块自己的提交路径，
// 避免粘贴和输入各提交一次。inputType 让块能区分粘贴与打字。
export const insertInlineHtml = (
  editable: HTMLElement,
  range: Range,
  html: string,
) => {
  const fragment = range.createContextualFragment(html)
  if (!fragment.childNodes.length) return false
  const lastNode = fragment.lastChild
  range.deleteContents()
  range.insertNode(fragment)
  if (lastNode) {
    selectAfterNode(editable, lastNode)
  } else {
    range.collapse(false)
  }
  const inputEvent =
    typeof InputEvent === 'function'
      ? new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })
      : new Event('input', { bubbles: true })
  editable.dispatchEvent(inputEvent)
  return true
}
