import { useCallback, useRef } from 'react'

// 跨块焦点恢复：document/ 不持有 DOM，只接收命令后的聚焦请求
export const useBlockFocus = () => {
  const editorRef = useRef<HTMLDivElement>(null)

  const focusBlock = useCallback((blockId: string) => {
    requestAnimationFrame(() => {
      Array.from(
        editorRef.current?.querySelectorAll<HTMLElement>('[data-block-id]') ??
          [],
      )
        .find((element) => element.dataset.blockId === blockId)
        ?.querySelector<HTMLElement>('[data-editor-input]')
        ?.focus()
    })
  }, [])

  return { editorRef, focusBlock }
}
