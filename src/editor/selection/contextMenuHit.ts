import { getCaretRangeAtPoint } from './caret'
import type { EditorSelection } from './selectionRange'

export const isPointInsideTextSelection = (
  selection: EditorSelection,
  x: number,
  y: number,
  target: Element,
) => {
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
