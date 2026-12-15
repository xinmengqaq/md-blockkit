import { useCallback, useRef } from 'react'

import { pointAtOffset } from './selectionRange'

export type BlockFocusPosition = 'start' | 'end' | { offset: number }

// 跨块焦点恢复：document/ 不持有 DOM，只接收命令后的聚焦请求。
// 不传 position 时保持旧行为，只聚焦不移动光标。
export const useBlockFocus = () => {
  const editorRef = useRef<HTMLDivElement>(null)

  const focusBlock = useCallback(
    (blockId: string, position?: BlockFocusPosition) => {
      requestAnimationFrame(() => {
        const editable = Array.from(
          editorRef.current?.querySelectorAll<HTMLElement>('[data-block-id]') ??
            [],
        )
          .find((element) => element.dataset.blockId === blockId)
          ?.querySelector<HTMLElement>('[data-editor-input]')
        if (!editable) return
        editable.focus()
        if (!position) return
        const length = editable.textContent?.length ?? 0
        const offset =
          position === 'start'
            ? 0
            : position === 'end'
              ? length
              : Math.max(0, Math.min(position.offset, length))
        const point = pointAtOffset(editable, offset)
        const range = document.createRange()
        range.setStart(point.node, point.offset)
        range.collapse(true)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      })
    },
    [],
  )

  return { editorRef, focusBlock }
}
