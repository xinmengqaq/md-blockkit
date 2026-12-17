import { plainTextToInlineHtml } from './clipboard'
import {
  resolveEditorSelection,
  type EditorSelection,
} from '../selection/selectionRange'

export type TextClipboardPayload = {
  text: string
  html: string
}

export const getSelectionClipboardPayload = (
  selection: EditorSelection,
): TextClipboardPayload => {
  const resolved = resolveEditorSelection(selection)
  const container = document.createElement('div')
  container.append(resolved.range.cloneContents())
  return {
    text: resolved.range.toString(),
    html: container.innerHTML,
  }
}

export const writeTextToClipboard = async (
  payload: TextClipboardPayload,
): Promise<boolean> => {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false
  const clipboard = navigator.clipboard
  if (
    payload.html &&
    typeof clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([payload.text], { type: 'text/plain' }),
          'text/html': new Blob([payload.html], { type: 'text/html' }),
        }),
      ])
      return true
    } catch {
      // 多类型写入不受支持时退回纯文本
    }
  }
  if (typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(payload.text)
      return true
    } catch {
      return false
    }
  }
  return false
}

export const readTextFromClipboard = async (): Promise<string | null> => {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return null
  const clipboard = navigator.clipboard
  if (typeof clipboard.readText === 'function') {
    try {
      return await clipboard.readText()
    } catch {
      // 继续尝试读取剪贴板项目
    }
  }
  if (typeof clipboard.read === 'function') {
    try {
      const items = await clipboard.read()
      for (const item of items) {
        if (!item.types.includes('text/plain')) continue
        const blob = await item.getType('text/plain')
        return await blob.text()
      }
    } catch {
      return null
    }
  }
  return null
}

export const replaceSelectionWithPlainText = (
  selection: EditorSelection,
  text: string,
): boolean => {
  const resolved = resolveEditorSelection(selection)
  const { editable, range } = resolved
  if (!editable.isConnected) return false
  const fragment = range.createContextualFragment(plainTextToInlineHtml(text))
  const lastNode = fragment.lastChild
  range.deleteContents()
  range.insertNode(fragment)
  const caret = document.createRange()
  if (lastNode) {
    caret.setStartAfter(lastNode)
  } else {
    caret.setStart(range.startContainer, range.startOffset)
  }
  caret.collapse(true)
  editable.dispatchEvent(new Event('input', { bubbles: true }))
  editable.focus()
  const browserSelection = window.getSelection()
  browserSelection?.removeAllRanges()
  browserSelection?.addRange(caret)
  return true
}

export const deleteSelectionContents = (selection: EditorSelection) => {
  const resolved = resolveEditorSelection(selection)
  const { editable, range } = resolved
  if (!editable.isConnected) return false
  range.deleteContents()
  const caret = range.cloneRange()
  caret.collapse(true)
  editable.dispatchEvent(new Event('input', { bubbles: true }))
  editable.focus()
  const browserSelection = window.getSelection()
  browserSelection?.removeAllRanges()
  browserSelection?.addRange(caret)
  return true
}
