import { useCallback, useEffect, useRef } from 'react'

import { pointAtOffset } from './selectionRange'

export type BlockFocusPosition =
  | 'start'
  | 'end'
  | { offset: number; itemId?: string }

export type BlockFocusSnapshot = {
  blockId: string
  editableIndex: number
  offset: number
  endOffset: number
  input: 'editable' | 'textarea'
}

const EDITABLE_SELECTOR =
  '[data-editor-input], .block-editor__code-textarea'
const OBJECT_FOCUS_SELECTOR = '[data-block-focus-target]'

const getTextOffset = (
  editable: HTMLElement,
  container: Node,
  offset: number,
) => {
  const before = document.createRange()
  before.selectNodeContents(editable)
  before.setEnd(container, offset)
  return before.toString().length
}

const findBlockElement = (editor: HTMLElement | null, blockId: string) =>
  Array.from(
    editor?.querySelectorAll<HTMLElement>('[data-block-id]') ?? [],
  ).find((element) => element.dataset.blockId === blockId)

const selectEditableOffset = (editable: HTMLElement, offset: number) => {
  const length = editable.textContent?.length ?? 0
  const point = pointAtOffset(editable, Math.max(0, Math.min(offset, length)))
  const range = document.createRange()
  range.setStart(point.node, point.offset)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

// 跨块焦点恢复：document/ 不持有 DOM，只接收命令后的聚焦请求。
// 不传 position 时保持旧行为，只聚焦不移动光标。
export const useBlockFocus = () => {
  const editorRef = useRef<HTMLDivElement>(null)
  const focusRequestRef = useRef(0)
  const focusCleanupRef = useRef<(() => void) | null>(null)

  useEffect(
    () => () => {
      focusCleanupRef.current?.()
    },
    [],
  )

  const focusBlock = useCallback(
    (blockId: string, position?: BlockFocusPosition) => {
      focusCleanupRef.current?.()
      const token = ++focusRequestRef.current
      let retries = 0
      let observer: MutationObserver | null = null
      const cleanup = () => {
        observer?.disconnect()
        observer = null
        if (focusCleanupRef.current === cleanup) {
          focusCleanupRef.current = null
        }
      }
      focusCleanupRef.current = cleanup
      const run = (fromObserver = false) => {
        if (token !== focusRequestRef.current) {
          cleanup()
          return
        }
        const block = findBlockElement(editorRef.current, blockId)
        if (!block) {
          if (!fromObserver && retries < 2) {
            retries += 1
            requestAnimationFrame(() => run())
          } else {
            cleanup()
          }
          return
        }
        const editables = Array.from(
          block.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR),
        )
        const itemId =
          position && typeof position === 'object' ? position.itemId : null
        const itemEditable = itemId
          ? Array.from(
              block.querySelectorAll<HTMLElement>('[data-list-item-id]'),
            )
              .find((item) => item.dataset.listItemId === itemId)
              ?.querySelector<HTMLElement>(EDITABLE_SELECTOR)
          : null
        const editable =
          itemEditable ??
          (position === 'end' ? editables.at(-1) : editables[0])
        if (!editable) {
          const focusTarget = block.querySelector<HTMLElement>(
            OBJECT_FOCUS_SELECTOR,
          )
          if (focusTarget) {
            focusTarget.focus()
            cleanup()
            return
          }
          if (block.querySelector('[data-block-load-failed]')) {
            cleanup()
            return
          }
          // 块组件按需加载时先渲染占位，等真实可聚焦内容挂载后再落焦点。
          const loading = block.querySelector('[data-block-loading]')
          if (
            !observer &&
            loading &&
            typeof MutationObserver !== 'undefined'
          ) {
            const root = editorRef.current
            if (!root) {
              cleanup()
              return
            }
            observer = new MutationObserver(() => run(true))
            observer.observe(root, {
              attributes: true,
              attributeFilter: ['data-block-load-failed'],
              childList: true,
              subtree: true,
            })
          } else if (!loading || typeof MutationObserver === 'undefined') {
            cleanup()
          }
          return
        }
        cleanup()
        editable.focus()
        if (!position) return
        if (editable instanceof HTMLTextAreaElement) {
          const length = editable.value.length
          const offset =
            position === 'start'
              ? 0
              : position === 'end'
                ? length
                : Math.max(0, Math.min(position.offset, length))
          editable.setSelectionRange(offset, offset)
          return
        }
        const length = editable.textContent?.length ?? 0
        const offset =
          position === 'start'
            ? 0
            : position === 'end'
              ? length
              : Math.max(0, Math.min(position.offset, length))
        selectEditableOffset(editable, offset)
      }
      requestAnimationFrame(() => run())
    },
    [],
  )

  const captureFocusPosition = useCallback((): BlockFocusSnapshot | null => {
    const editor = editorRef.current
    if (!editor) return null
    const active = document.activeElement
    if (
      active instanceof HTMLTextAreaElement &&
      editor.contains(active) &&
      active.matches('.block-editor__code-textarea')
    ) {
      const block = active.closest<HTMLElement>('[data-block-id]')
      if (!block?.dataset.blockId) return null
      const editables = Array.from(
        block.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR),
      )
      const editableIndex = Math.max(0, editables.indexOf(active))
      return {
        blockId: block.dataset.blockId,
        editableIndex,
        offset: active.selectionStart ?? 0,
        endOffset: active.selectionEnd ?? active.selectionStart ?? 0,
        input: 'textarea',
      }
    }

    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return null
    const range = selection.getRangeAt(0)
    if (
      !editor.contains(range.startContainer) ||
      !editor.contains(range.endContainer)
    ) {
      return null
    }
    const startElement =
      range.startContainer instanceof HTMLElement
        ? range.startContainer
        : range.startContainer.parentElement
    const editable = startElement?.closest<HTMLElement>(
      '[data-editor-input]',
    )
    if (!editable || !editor.contains(editable)) return null
    const block = editable.closest<HTMLElement>('[data-block-id]')
    if (!block?.dataset.blockId) return null
    const editables = Array.from(
      block.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR),
    )
    const editableIndex = Math.max(0, editables.indexOf(editable))
    const offset = getTextOffset(
      editable,
      range.startContainer,
      range.startOffset,
    )
    const endOffset =
      range.collapsed
        ? offset
        : getTextOffset(editable, range.endContainer, range.endOffset)
    return {
      blockId: block.dataset.blockId,
      editableIndex,
      offset,
      endOffset: Math.max(offset, endOffset),
      input: 'editable',
    }
  }, [])

  const restoreFocusPosition = useCallback(
    (snapshot: BlockFocusSnapshot) => {
      requestAnimationFrame(() => {
        const block = findBlockElement(editorRef.current, snapshot.blockId)
        if (!block) return
        const editables = Array.from(
          block.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR),
        )
        const editable =
          editables[snapshot.editableIndex] ?? editables[0] ?? null
        if (!editable) return
        editable.focus()
        if (
          snapshot.input === 'textarea' &&
          editable instanceof HTMLTextAreaElement
        ) {
          const length = editable.value.length
          const start = Math.max(0, Math.min(snapshot.offset, length))
          const end = Math.max(start, Math.min(snapshot.endOffset, length))
          editable.setSelectionRange(start, end)
          return
        }
        if (snapshot.offset === snapshot.endOffset) {
          selectEditableOffset(editable, snapshot.offset)
          return
        }
        const length = editable.textContent?.length ?? 0
        const startPoint = pointAtOffset(
          editable,
          Math.max(0, Math.min(snapshot.offset, length)),
        )
        const endPoint = pointAtOffset(
          editable,
          Math.max(0, Math.min(snapshot.endOffset, length)),
        )
        const range = document.createRange()
        range.setStart(startPoint.node, startPoint.offset)
        range.setEnd(endPoint.node, endPoint.offset)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      })
    },
    [],
  )

  return {
    editorRef,
    focusBlock,
    captureFocusPosition,
    restoreFocusPosition,
  }
}
