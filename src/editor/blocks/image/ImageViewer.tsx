import { useOverlay } from '@/ui/overlay'
import { Maximize2, Minus, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'

import { isComposingKeyboardEvent } from '@/composition'
import { usePresenceMotion } from '@/motion'
import { text } from '@/text'

type ImageViewerProps = {
  url: string
  alt?: string
  onClose: () => void
}

const MIN_SCALE = 0.05
const MAX_SCALE = 20
const VIEWER_PADDING = 32

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

export const ImageViewer = ({ url, alt = '', onClose }: ImageViewerProps) => {
  const { portalContainer } = useOverlay()
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const [open, setOpen] = useState(true)
  const openRef = useRef(true)
  openRef.current = open
  const requestCloseRef = useRef<() => void>(() => {})
  requestCloseRef.current = () => {
    if (!openRef.current) return
    setOpen(false)
  }
  const { ref: rootRef, rendered } = usePresenceMotion<HTMLDivElement>({
    open,
    variant: 'viewer',
    onExited: () => onCloseRef.current(),
  })
  const viewportRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const previousScrollRef = useRef({ x: 0, y: 0 })
  const suppressClickRef = useRef(false)
  const suppressTimerRef = useRef<number | null>(null)
  const panRef = useRef<{
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
    moved: boolean
  } | null>(null)
  const [panning, setPanning] = useState(false)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(
    null,
  )
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [fitMode, setFitMode] = useState(true)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    setNatural(null)
    setFitMode(true)
    setZoom(1)
  }, [url])

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    previousScrollRef.current = { x: window.scrollX, y: window.scrollY }
    rootRef.current?.focus({ preventScroll: true })

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isComposingKeyboardEvent(event)) return
      event.preventDefault()
      event.stopPropagation()
      requestCloseRef.current()
    }
    window.addEventListener('keydown', handleKeyDown, true)

    const measure = () => {
      const element = viewportRef.current
      if (!element) return
      setViewport({
        width: element.clientWidth || window.innerWidth,
        height: element.clientHeight || window.innerHeight,
      })
    }
    measure()
    window.addEventListener('resize', measure)

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('resize', measure)
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current)
        suppressTimerRef.current = null
      }
      previousFocusRef.current?.focus({ preventScroll: true })
      const { x, y } = previousScrollRef.current
      if (window.scrollX !== x || window.scrollY !== y) {
        window.scrollTo(x, y)
      }
    }
  }, [rootRef])

  useEffect(() => {
    if (!panning) return
    const handleMove = (event: PointerEvent) => {
      const pan = panRef.current
      const viewportElement = viewportRef.current
      if (!pan || !viewportElement) return
      const dx = event.clientX - pan.startX
      const dy = event.clientY - pan.startY
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) pan.moved = true
      viewportElement.scrollLeft = pan.scrollLeft - dx
      viewportElement.scrollTop = pan.scrollTop - dy
    }
    const finish = () => {
      const pan = panRef.current
      panRef.current = null
      setPanning(false)
      if (pan?.moved) {
        suppressClickRef.current = true
        if (suppressTimerRef.current !== null) {
          window.clearTimeout(suppressTimerRef.current)
        }
        suppressTimerRef.current = window.setTimeout(() => {
          suppressClickRef.current = false
          suppressTimerRef.current = null
        }, 0)
      }
    }
    const handleCancel = () => {
      panRef.current = null
      setPanning(false)
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', handleCancel)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', handleCancel)
    }
  }, [panning])

  const availableWidth = Math.max(
    1,
    (viewport.width || window.innerWidth) - VIEWER_PADDING,
  )
  const fitScale =
    natural && natural.width > 0 ? availableWidth / natural.width : null
  const displayScale = fitMode && fitScale !== null ? fitScale : zoom
  const displayWidth =
    fitMode
      ? natural
        ? availableWidth
        : null
      : natural
        ? natural.width * zoom
        : null
  const percent = Math.max(1, Math.round(displayScale * 100))
  const isActual = !fitMode && Math.abs(zoom - 1) < 0.001

  const changeZoom = (factor: number) => {
    const currentScale = displayScale
    const next = clamp(currentScale * factor, MIN_SCALE, MAX_SCALE)
    setFitMode(false)
    setZoom(next)
  }

  const handlePanStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !openRef.current) return
    const target = event.target as HTMLElement
    if (target.closest('button')) return
    const viewportElement = viewportRef.current
    if (!viewportElement) return
    const canPan =
      viewportElement.scrollWidth > viewportElement.clientWidth ||
      viewportElement.scrollHeight > viewportElement.clientHeight ||
      !fitMode
    if (!canPan) return
    panRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: viewportElement.scrollLeft,
      scrollTop: viewportElement.scrollTop,
      moved: false,
    }
    setPanning(true)
  }

  const handleBackdropClick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    const target = event.target as HTMLElement
    if (
      target.closest(
        '.block-editor__image-viewer__bar, .block-editor__image-viewer__frame',
      )
    ) {
      return
    }
    requestCloseRef.current()
  }

  if (typeof document === 'undefined' || !rendered) return null

  return createPortal(
    <div
      ref={rootRef}
      aria-label={text.image.viewerLabel}
      aria-modal="true"
      className="block-editor__image-viewer"
      role="dialog"
      tabIndex={-1}
      onClick={handleBackdropClick}
    >
      <div className="block-editor__image-viewer__bar">
        <div className="block-editor__image-viewer__modes">
          <button
            aria-pressed={fitMode}
            type="button"
            onClick={() => setFitMode(true)}
          >
            <Maximize2 aria-hidden="true" />
            <span>{text.image.viewerFitWidth}</span>
          </button>
          <button
            aria-pressed={isActual}
            type="button"
            onClick={() => {
              setFitMode(false)
              setZoom(1)
            }}
          >
            <span>{text.image.viewerActualSize}</span>
          </button>
        </div>
        <div className="block-editor__image-viewer__zoom">
          <button
            aria-label={text.image.viewerZoomOut}
            disabled={displayScale <= MIN_SCALE}
            type="button"
            onClick={() => changeZoom(0.8)}
          >
            <Minus aria-hidden="true" />
          </button>
          <output aria-label={text.image.viewerZoomOutput}>{percent}%</output>
          <button
            aria-label={text.image.viewerZoomIn}
            disabled={displayScale >= MAX_SCALE}
            type="button"
            onClick={() => changeZoom(1.25)}
          >
            <Plus aria-hidden="true" />
          </button>
        </div>
        <button
          aria-label={text.image.viewerClose}
          className="block-editor__image-viewer__close"
          type="button"
          onClick={() => requestCloseRef.current()}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <div
        ref={viewportRef}
        className={`block-editor__image-viewer__viewport${panning ? ' is-panning' : ''}`}
        onPointerDown={handlePanStart}
      >
        <div className="block-editor__image-viewer__canvas">
          <div
            className="block-editor__image-viewer__frame"
            data-image-viewer-frame
          >
            <img
              alt={text.image.viewerAlt(alt)}
              draggable={false}
              src={url}
              style={
                displayWidth !== null
                  ? { width: `${displayWidth}px` }
                  : { width: '100%' }
              }
              onLoad={(event) => {
                const image = event.currentTarget
                if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                  setNatural({
                    width: image.naturalWidth,
                    height: image.naturalHeight,
                  })
                }
              }}
            />
          </div>
        </div>
      </div>
    </div>,
    portalContainer ?? document.body,
  )
}
