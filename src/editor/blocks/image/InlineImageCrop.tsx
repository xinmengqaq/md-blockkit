import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { getRotatedLayout, type CropRect } from '@/images/crop/cropState'
import { useEnterMotion } from '@/motion'
import type { ImageBlock as ImageBlockType } from '@/model/types'
import { text } from '@/text'
import { Button } from '@/ui'

import type { EditorImageUpload } from '../../interactions/useEditorImageUpload'

type InlineImageCropProps = {
  block: ImageBlockType
  imageUpload: EditorImageUpload
}

type CropHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const MIN_CROP_SIZE = 0.02

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const HANDLES: Array<{ id: Exclude<CropHandle, 'move'>; className: string }> = [
  { id: 'nw', className: 'is-nw' },
  { id: 'n', className: 'is-n' },
  { id: 'ne', className: 'is-ne' },
  { id: 'e', className: 'is-e' },
  { id: 'se', className: 'is-se' },
  { id: 's', className: 'is-s' },
  { id: 'sw', className: 'is-sw' },
  { id: 'w', className: 'is-w' },
]

export const InlineImageCrop = ({
  block,
  imageUpload,
}: InlineImageCropProps) => {
  const session = imageUpload.inlineCrop
  const workspaceRef = useEnterMotion<HTMLDivElement>('inline')
  const cleanupDragRef = useRef<(() => void) | null>(null)
  const uploadRef = useRef(imageUpload)
  uploadRef.current = imageUpload

  useEffect(() => () => cleanupDragRef.current?.(), [])

  const activeBlockId = session?.blockId
  const activeSourceUrl = session?.sourceUrl

  useEffect(() => {
    if (!activeBlockId) return
    workspaceRef.current?.focus({ preventScroll: true })
    return () => cleanupDragRef.current?.()
  }, [activeBlockId, activeSourceUrl, workspaceRef])

  if (!session || session.blockId !== block.id) return null

  const natural = session.naturalSize
  const layout = natural
    ? getRotatedLayout(natural.width, natural.height, session.state.rotation)
    : null

  const focusFigure = () => {
    workspaceRef.current
      ?.closest<HTMLElement>('[data-block-focus-target]')
      ?.focus({ preventScroll: true })
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      imageUpload.cancelInlineCrop(session.blockId)
      focusFigure()
      return
    }
    if (event.key === 'Enter') {
      const target = event.target as HTMLElement
      if (target.closest('button, input, select, textarea')) return
      event.preventDefault()
      event.stopPropagation()
      void imageUpload.applyInlineCrop(session.blockId)
    }
  }

  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || session.applying) return
    const target = event.target as HTMLElement
    const handleElement = target.closest<HTMLElement>('[data-crop-handle]')
    if (!handleElement && !target.closest('.block-editor__image-crop-box')) {
      return
    }
    const handle = (handleElement?.dataset.cropHandle ?? 'move') as CropHandle
    const canvas = event.currentTarget.closest<HTMLElement>(
      '.block-editor__image-crop-canvas',
    )
    const bounds = canvas?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return
    event.preventDefault()
    event.stopPropagation()
    const startRect = { ...session.state.rect }
    const startX = event.clientX
    const startY = event.clientY

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / bounds.width
      const dy = (moveEvent.clientY - startY) / bounds.height
      const next: CropRect = { ...startRect }
      if (handle === 'move') {
        next.x = clamp(startRect.x + dx, 0, 1 - startRect.width)
        next.y = clamp(startRect.y + dy, 0, 1 - startRect.height)
      } else {
        if (handle.includes('e')) {
          next.width = clamp(
            startRect.width + dx,
            MIN_CROP_SIZE,
            1 - startRect.x,
          )
        }
        if (handle.includes('w')) {
          const right = startRect.x + startRect.width
          const x = clamp(startRect.x + dx, 0, right - MIN_CROP_SIZE)
          next.x = x
          next.width = right - x
        }
        if (handle.includes('s')) {
          next.height = clamp(
            startRect.height + dy,
            MIN_CROP_SIZE,
            1 - startRect.y,
          )
        }
        if (handle.includes('n')) {
          const bottom = startRect.y + startRect.height
          const y = clamp(startRect.y + dy, 0, bottom - MIN_CROP_SIZE)
          next.y = y
          next.height = bottom - y
        }
      }
      uploadRef.current.updateInlineCropRect(session.blockId, next)
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleCancel)
      cleanupDragRef.current = null
    }
    const handleUp = () => cleanup()
    const handleCancel = () => {
      uploadRef.current.updateInlineCropRect(session.blockId, startRect)
      cleanup()
    }
    cleanupDragRef.current = cleanup
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
  }

  const canvasStyle = layout
    ? {
        width: `min(100%, ${layout.aspectRatio * 65}vh)`,
        aspectRatio: layout.aspectRatio,
      }
    : undefined

  return (
    <div
      ref={workspaceRef}
      className="block-editor__image-crop-workspace"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      <div
        aria-label={text.image.cropBarLabel}
        className="block-editor__image-crop-bar"
        role="toolbar"
      >
        <Button
          onClick={() => {
            imageUpload.cancelInlineCrop(session.blockId)
            focusFigure()
          }}
          size="sm"
          variant="secondary"
        >
          {text.image.cropCancel}
        </Button>
        <Button
          disabled={session.applying}
          onClick={() => imageUpload.resetInlineCrop(session.blockId)}
          size="sm"
          variant="secondary"
        >
          {text.image.cropReset}
        </Button>
        <Button
          disabled={session.applying}
          onClick={() => imageUpload.openInlineCropModal(session.blockId)}
          size="sm"
          variant="secondary"
        >
          {text.image.cropMore}
        </Button>
        <Button
          loading={session.applying}
          onClick={() => void imageUpload.applyInlineCrop(session.blockId)}
          size="sm"
        >
          {text.image.cropApply}
        </Button>
      </div>
      {session.remoteOnly ? (
        <p className="block-editor__image-crop-notice">
          {text.image.cropRemoteOnly}
        </p>
      ) : null}
      {session.error ? (
        <p className="block-editor__image-crop-error" role="alert">
          {session.error}
        </p>
      ) : null}
      <div className="block-editor__image-crop-stage">
        <div
          className="block-editor__image-crop-canvas"
          style={canvasStyle}
        >
          {natural && layout ? (
            <img
              alt={text.image.cropSourceAlt}
              className="block-editor__image-crop-rotated"
              draggable={false}
              src={session.sourceUrl}
              style={{
                width: `${layout.imageWidthPercent}%`,
                height: `${layout.imageHeightPercent}%`,
                transform: `translate(-50%, -50%) rotate(${session.state.rotation}deg)`,
              }}
              onLoad={(event) => {
                const image = event.currentTarget
                if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                  imageUpload.reportInlineCropNaturalSize(session.blockId, {
                    width: image.naturalWidth,
                    height: image.naturalHeight,
                  })
                }
              }}
            />
          ) : (
            <img
              alt={text.image.cropSourceAlt}
              className="block-editor__image-crop-loading"
              draggable={false}
              src={session.sourceUrl}
              onLoad={(event) => {
                const image = event.currentTarget
                if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                  imageUpload.reportInlineCropNaturalSize(session.blockId, {
                    width: image.naturalWidth,
                    height: image.naturalHeight,
                  })
                }
              }}
            />
          )}
          {natural ? (
            <>
              <div
                aria-label={text.image.cropFrameLabel}
                className="block-editor__image-crop-overlay"
                role="group"
              >
                <div
                  className="block-editor__image-crop-box"
                  data-crop-handle="move"
                  role="presentation"
                  style={{
                    left: `${session.state.rect.x * 100}%`,
                    top: `${session.state.rect.y * 100}%`,
                    width: `${session.state.rect.width * 100}%`,
                    height: `${session.state.rect.height * 100}%`,
                  }}
                  onPointerDown={startDrag}
                >
                  {HANDLES.map((handle) => (
                    <span
                      key={handle.id}
                      aria-hidden="true"
                      className={`block-editor__image-crop-handle ${handle.className}`}
                      data-crop-handle={handle.id}
                    />
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
