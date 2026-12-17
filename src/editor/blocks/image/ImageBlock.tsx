import { ImageOff } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'

import type { ImageBlock as ImageBlockType } from '@/model/types'
import { text } from '@/text'

import type { EditorImageUpload } from '../../interactions/useEditorImageUpload'
import { InlineImageCrop } from './InlineImageCrop'
import { useImageResizeDrag } from './useImageResizeDrag'

type ImageBlockProps = {
  block: ImageBlockType
  disabled: boolean
  readOnly: boolean
  readingMode?: boolean
  embedded?: boolean
  selected?: boolean
  imageUpload?: EditorImageUpload
  onSelect?: (element: HTMLElement) => void
  onWidthChange?: (width: number) => void
  onContinueWriting?: () => void
  onView?: () => void
}

export const ImageBlock = ({
  block,
  disabled,
  readOnly,
  readingMode = false,
  embedded = false,
  selected,
  imageUpload,
  onSelect,
  onWidthChange,
  onContinueWriting,
  onView,
}: ImageBlockProps) => {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const figureRef = useRef<HTMLElement>(null)
  const locked = readOnly || disabled
  const inlineCropActive = imageUpload?.inlineCrop?.blockId === block.id
  const justifyItems =
    block.align === 'left'
      ? 'start'
      : block.align === 'right'
        ? 'end'
        : 'center'

  useEffect(() => {
    setFailed(false)
    setLoaded(false)
  }, [block.url])

  const resize = useImageResizeDrag({
    block,
    containerRef: figureRef,
    disabled: locked || !loaded || inlineCropActive || failed,
    onCommit: (width) => onWidthChange?.(width),
  })

  const showPlaceholder = !block.url || failed
  const showHandles =
    Boolean(selected) &&
    loaded &&
    !locked &&
    !inlineCropActive &&
    !showPlaceholder

  const handleFigureKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (readingMode) {
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault()
        onView?.()
      }
      return
    }
    if (locked) return
    if (event.nativeEvent.isComposing) return
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
      return
    }
    if ((event.target as HTMLElement).closest('button, input, textarea, select')) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    onContinueWriting?.()
  }

  const handleDoubleClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (readingMode) {
      if (!block.url) return
      event.preventDefault()
      onView?.()
      return
    }
    if (locked || inlineCropActive) return
    if ((event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    onView?.()
  }

  if (readingMode && !block.url) return null

  return (
    <figure
      ref={figureRef}
      aria-selected={selected || undefined}
      className="block-editor__image"
      data-block-focus-target
      style={{ textAlign: block.align, justifyItems }}
      tabIndex={readingMode || !locked ? 0 : undefined}
      onClick={(event) => {
        if (readingMode) {
          if ((event.target as HTMLElement).closest('button')) return
          if (block.url) onView?.()
          return
        }
        if (locked) return
        if ((event.target as HTMLElement).closest('button')) return
        if (inlineCropActive) return
        event.currentTarget.focus({ preventScroll: true })
        onSelect?.(event.currentTarget)
      }}
      onDoubleClick={handleDoubleClick}
      onFocus={(event) => {
        if (event.target !== event.currentTarget) return
        if (readingMode) return
        if (event.currentTarget.dataset.suppressImageSelect === 'true') {
          delete event.currentTarget.dataset.suppressImageSelect
          return
        }
        if (!locked && !inlineCropActive) onSelect?.(event.currentTarget)
      }}
      onKeyDown={handleFigureKeyDown}
    >
      {inlineCropActive && imageUpload ? (
        <InlineImageCrop block={block} imageUpload={imageUpload} />
      ) : showPlaceholder ? (
        <div className="block-editor__image-placeholder">
          <ImageOff aria-hidden="true" />
          <span>
            {failed ? text.image.loadFailed : text.image.noImage}
          </span>
          {block.alt ? (
            <p className="block-editor__image-placeholder-alt">
              {text.image.altPrefix(block.alt)}
            </p>
          ) : null}
          {block.url ? (
            <code className="block-editor__image-placeholder-url">
              {block.url}
            </code>
          ) : null}
          {!readOnly && !embedded ? (
            <div className="block-editor__image-placeholder-actions">
              {block.url ? (
                <button
                  disabled={disabled}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    setFailed(false)
                    setLoaded(false)
                    setRetryKey((value) => value + 1)
                  }}
                >
                  {text.image.retry}
                </button>
              ) : null}
              <button
                disabled={disabled}
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  imageUpload?.openReplace(block.id)
                }}
              >
                {text.image.replace}
              </button>
              <button
                disabled={disabled}
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  imageUpload?.setRemoveBlock(block)
                }}
              >
                {text.image.remove}
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div
          className="block-editor__image-stage"
          style={{ width: `${resize.previewWidth}%` }}
        >
          <img
            key={`${block.url}:${retryKey}`}
            alt={block.alt ?? ''}
            draggable={false}
            src={block.url}
            style={{ width: '100%' }}
            onError={() => {
              setFailed(true)
              setLoaded(false)
            }}
            onLoad={() => {
              setLoaded(true)
              setFailed(false)
            }}
          />
          {showHandles ? (
            <>
              {block.align !== 'right' ? (
                <div
                  aria-label={
                    block.align === 'center'
                      ? text.image.resizeHandleCenterRight
                      : text.image.resizeHandleRight
                  }
                  aria-orientation="vertical"
                  className="block-editor__image-resize-handle is-right"
                  data-image-resize-handle="right"
                  onPointerDown={(event) => resize.beginDrag('right', event)}
                  role="separator"
                  tabIndex={-1}
                  title={
                    block.align === 'center'
                      ? text.image.resizeHandleCenterRight
                      : text.image.resizeHandleRight
                  }
                />
              ) : null}
              {block.align !== 'left' ? (
                <div
                  aria-label={
                    block.align === 'center'
                      ? text.image.resizeHandleCenterLeft
                      : text.image.resizeHandleLeft
                  }
                  aria-orientation="vertical"
                  className="block-editor__image-resize-handle is-left"
                  data-image-resize-handle="left"
                  onPointerDown={(event) => resize.beginDrag('left', event)}
                  role="separator"
                  tabIndex={-1}
                  title={
                    block.align === 'center'
                      ? text.image.resizeHandleCenterLeft
                      : text.image.resizeHandleLeft
                  }
                />
              ) : null}
            </>
          ) : null}
          {resize.drag ? (
            <div
              className="block-editor__image-resize-badge"
              role="status"
            >
              {text.image.resizeBadge(resize.drag.currentWidth)}
            </div>
          ) : null}
        </div>
      )}
    </figure>
  )
}
