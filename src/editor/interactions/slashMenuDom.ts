import type { SlashMenuAnchorRect } from './slashMenuTypes'

export const findSlashBlockElement = (
  editor: HTMLElement | null,
  blockId: string,
): HTMLElement | null => {
  if (!editor) return null
  return (
    Array.from(
      editor.querySelectorAll<HTMLElement>('[data-block-id]'),
    ).find((element) => element.dataset.blockId === blockId) ?? null
  )
}

export const findSlashEditable = (
  editor: HTMLElement | null,
  blockId: string,
  itemId: string | null,
): HTMLElement | null => {
  const block = findSlashBlockElement(editor, blockId)
  if (!block) return null
  if (itemId) {
    const item = Array.from(
      block.querySelectorAll<HTMLElement>('[data-list-item-id]'),
    ).find((element) => element.dataset.listItemId === itemId)
    return (
      item?.querySelector<HTMLElement>('[data-editor-input]') ?? null
    )
  }
  return block.querySelector<HTMLElement>('[data-editor-input]') ?? null
}

const toAnchorRect = (rect: {
  x?: number
  y?: number
  left?: number
  top?: number
  width?: number
  height?: number
}): SlashMenuAnchorRect | null => {
  const x = rect.x ?? rect.left
  const y = rect.y ?? rect.top
  const width = rect.width
  const height = rect.height
  if (
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined ||
    ![x, y, width, height].every(Number.isFinite)
  ) {
    return null
  }
  if (width === 0 && height === 0) return null
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
  }
}

const readElementRect = (
  element: HTMLElement | null,
): SlashMenuAnchorRect | null => {
  if (!element) return null
  try {
    return toAnchorRect(element.getBoundingClientRect())
  } catch {
    return null
  }
}

const measureSlashCharRect = (
  editable: HTMLElement,
): SlashMenuAnchorRect | null => {
  try {
    const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node) {
      const content = node.textContent ?? ''
      const index = content.indexOf('/')
      if (index >= 0) {
        const range = document.createRange()
        range.setStart(node, index)
        range.setEnd(node, index + 1)
        const rect =
          typeof range.getBoundingClientRect === 'function'
            ? range.getBoundingClientRect()
            : null
        const measured = rect ? toAnchorRect(rect) : null
        if (measured) return measured
        const clientRects =
          typeof range.getClientRects === 'function'
            ? range.getClientRects()
            : []
        for (const clientRect of Array.from(clientRects)) {
          const fromClient = toAnchorRect(clientRect)
          if (fromClient) return fromClient
        }
      }
      node = walker.nextNode()
    }
  } catch {
    return null
  }
  return null
}

// 锚点始终优先取 `/` 字符的可见位置，量不到时退回可编辑区域和整块区域。
// jsdom 中没有布局矩形，返回 null 由调用方使用零矩形兜底。
export const measureSlashAnchorRect = (
  editor: HTMLElement | null,
  blockId: string,
  itemId: string | null,
  editableOverride?: HTMLElement | null,
): SlashMenuAnchorRect | null => {
  const editable =
    editableOverride ?? findSlashEditable(editor, blockId, itemId)
  if (!editable) return null
  return (
    measureSlashCharRect(editable) ??
    readElementRect(editable) ??
    readElementRect(findSlashBlockElement(editor, blockId))
  )
}

export const toClientRectObject = (rect: SlashMenuAnchorRect | null) =>
  rect ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  }
