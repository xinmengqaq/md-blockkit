import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import type { ImageBlock, TextAlign } from '@/model/types'

type ResizeSide = 'left' | 'right'

type ResizeDrag = {
  side: ResizeSide
  startX: number
  startWidth: number
  containerWidth: number
  currentWidth: number
}

type UseImageResizeDragOptions = {
  block: ImageBlock
  containerRef: RefObject<HTMLElement | null>
  disabled: boolean
  onCommit: (width: number) => void
}

const clampWidth = (value: number) => Math.min(100, Math.max(1, Math.round(value)))

export const useImageResizeDrag = ({
  block,
  containerRef,
  disabled,
  onCommit,
}: UseImageResizeDragOptions) => {
  const [drag, setDrag] = useState<ResizeDrag | null>(null)
  const dragRef = useRef<ResizeDrag | null>(null)
  const onCommitRef = useRef(onCommit)
  const cleanupRef = useRef<(() => void) | null>(null)
  onCommitRef.current = onCommit

  const clearListeners = () => {
    cleanupRef.current?.()
    cleanupRef.current = null
  }

  useEffect(() => () => clearListeners(), [])

  useEffect(() => {
    if (!disabled) return
    clearListeners()
    dragRef.current = null
    setDrag(null)
  }, [disabled])

  const beginDrag = (side: ResizeSide, event: ReactPointerEvent<HTMLElement>) => {
    if (disabled || event.button !== 0) return
    const container = containerRef.current
    const rect = container?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    event.preventDefault()
    event.stopPropagation()
    clearListeners()
    const startWidth = block.width ?? 100
    const nextDrag: ResizeDrag = {
      side,
      startX: event.clientX,
      startWidth,
      containerWidth: rect.width,
      currentWidth: startWidth,
    }
    dragRef.current = nextDrag
    setDrag(nextDrag)

    const align: TextAlign = block.align
    const handleMove = (moveEvent: PointerEvent) => {
      const current = dragRef.current
      if (!current) return
      const dx = moveEvent.clientX - current.startX
      const startPx = (current.startWidth / 100) * current.containerWidth
      let nextPx = startPx
      if (align === 'center') {
        nextPx =
          current.side === 'right' ? startPx + dx * 2 : startPx - dx * 2
      } else if (align === 'right') {
        nextPx = startPx - dx
      } else {
        nextPx = startPx + dx
      }
      const percent = clampWidth((nextPx / current.containerWidth) * 100)
      if (percent === current.currentWidth) return
      const updated = { ...current, currentWidth: percent }
      dragRef.current = updated
      setDrag(updated)
    }
    const finish = (commit: boolean) => {
      const current = dragRef.current
      clearListeners()
      dragRef.current = null
      setDrag(null)
      if (!current) return
      if (commit && current.currentWidth !== current.startWidth) {
        onCommitRef.current(current.currentWidth)
      }
    }
    const handleUp = () => finish(true)
    const handleCancel = () => finish(false)
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape' || isComposingKeyboardEvent(keyEvent)) return
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      finish(false)
    }
    cleanupRef.current = () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleCancel)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
    window.addEventListener('keydown', handleKeyDown, true)
  }

  return {
    drag,
    previewWidth: drag?.currentWidth ?? block.width ?? 100,
    beginDrag,
  }
}
