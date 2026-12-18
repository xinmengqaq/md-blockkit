import { getCaretRangeAtPoint } from './caret'
import type { EditorSelection } from './selectionRange'

export const SELECTION_SAFE_PADDING = 6

const hasUsableRect = (rect: DOMRect) =>
  Number.isFinite(rect.left) &&
  Number.isFinite(rect.right) &&
  Number.isFinite(rect.top) &&
  Number.isFinite(rect.bottom) &&
  rect.width > 0 &&
  rect.height > 0

const isPointInPaddedRect = (
  rect: DOMRect,
  x: number,
  y: number,
  padding: number,
) =>
  x >= rect.left - padding &&
  x <= rect.right + padding &&
  y >= rect.top - padding &&
  y <= rect.bottom + padding

export const isPointInsideTextSelection = (
  selection: EditorSelection,
  x: number,
  y: number,
  target: Element,
) => {
  // 有真实排版矩形时按选区矩形外扩安全边距判断，多行选区逐行命中。
  if (typeof selection.range.getClientRects === 'function') {
    const rects = Array.from(selection.range.getClientRects()).filter(
      hasUsableRect,
    )
    if (rects.length > 0) {
      return rects.some((rect) =>
        isPointInPaddedRect(rect, x, y, SELECTION_SAFE_PADDING),
      )
    }
  }

  // 没有可用矩形（jsdom 等）时回退到光标点与目标元素判断。
  const caret = getCaretRangeAtPoint(x, y)
  if (caret && selection.editable.contains(caret.startContainer)) {
    const range = selection.range
    if (typeof range.comparePoint === 'function') {
      try {
        return range.comparePoint(caret.startContainer, caret.startOffset) === 0
      } catch {
        // 节点不在同一棵树时退回目标判断
      }
    }
    if (typeof range.isPointInRange === 'function') {
      try {
        return range.isPointInRange(caret.startContainer, caret.startOffset)
      } catch {
        // 同上
      }
    }
  }
  if (caret) return false
  const editable = target.closest<HTMLElement>('[data-editor-input]')
  return editable === selection.editable || selection.editable.contains(target)
}

export const isPointInsideCellSelection = (
  selectedIds: readonly string[],
  getCellElement: (cellId: string) => Element | null | undefined,
  x: number,
  y: number,
) => {
  for (const cellId of selectedIds) {
    const element = getCellElement(cellId)
    if (!element) continue
    const rect = element.getBoundingClientRect()
    if (!hasUsableRect(rect)) continue
    if (isPointInPaddedRect(rect, x, y, SELECTION_SAFE_PADDING)) return true
  }
  return false
}
