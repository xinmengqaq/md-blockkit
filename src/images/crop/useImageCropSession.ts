import { useCallback, useEffect, useRef, useState } from 'react'
import type { Area, MediaSize, Point } from 'react-easy-crop'

import {
  cropStateToPercentages,
  createFullCropState,
  cropStatesEqual,
  pixelsToCropState,
  type ImageCropState,
} from './cropState'

const MIN_ZOOM = 1
const MAX_ZOOM = 10

type UseImageCropSessionOptions = {
  open: boolean
  file: File | null
  state: ImageCropState
  onStateChange: (state: ImageCropState) => void
  onNaturalSize?: (size: { width: number; height: number }) => void
  sourceUrl?: string | null
}

export const useImageCropSession = ({
  open,
  file,
  state,
  onStateChange,
  onNaturalSize,
  sourceUrl: providedSourceUrl,
}: UseImageCropSessionOptions) => {
  const [ownSourceUrl, setOwnSourceUrl] = useState<string | null>(null)
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [naturalSize, setNaturalSize] = useState<{
    width: number
    height: number
  } | null>(null)
  const [initialPercentages] = useState<Area | null>(() =>
    open && file ? cropStateToPercentages(state) : null,
  )
  const stateRef = useRef(state)
  const naturalSizeRef = useRef<{ width: number; height: number } | null>(null)
  const onStateChangeRef = useRef(onStateChange)
  const onNaturalSizeRef = useRef(onNaturalSize)
  const readyRef = useRef(false)

  stateRef.current = state
  onStateChangeRef.current = onStateChange
  onNaturalSizeRef.current = onNaturalSize
  naturalSizeRef.current = naturalSize

  useEffect(() => {
    if (providedSourceUrl || !open || !file) {
      setOwnSourceUrl(null)
      return
    }
    const nextUrl = URL.createObjectURL(file)
    setOwnSourceUrl(nextUrl)
    return () => URL.revokeObjectURL(nextUrl)
  }, [file, open, providedSourceUrl])

  const sourceUrl = providedSourceUrl ?? ownSourceUrl
  const effectiveAspect =
    state.aspect ??
    (naturalSize && naturalSize.height > 0
      ? naturalSize.width / naturalSize.height
      : 1)

  const handleMediaLoaded = useCallback((media: MediaSize) => {
    const size = {
      width: media.naturalWidth,
      height: media.naturalHeight,
    }
    setNaturalSize(size)
    naturalSizeRef.current = size
    readyRef.current = true
    onNaturalSizeRef.current?.(size)
    const current = stateRef.current
    if (
      current.aspect === null &&
      media.naturalWidth > 0 &&
      media.naturalHeight > 0
    ) {
      onStateChangeRef.current({
        ...current,
        aspect: media.naturalWidth / media.naturalHeight,
      })
    }
  }, [])

  const handleCropComplete = useCallback((_area: Area, pixels: Area) => {
    if (!readyRef.current) return
    const natural = naturalSizeRef.current
    if (!natural || natural.width <= 0 || natural.height <= 0) return
    const current = stateRef.current
    const next = pixelsToCropState(
      pixels,
      natural.width,
      natural.height,
      current.rotation,
      current.aspect ?? undefined,
    )
    if (cropStatesEqual(next, current)) return
    onStateChangeRef.current(next)
  }, [])

  const handleRotationChange = useCallback((rotation: number) => {
    const current = stateRef.current
    if (current.rotation === rotation) return
    onStateChangeRef.current({ ...current, rotation })
  }, [])

  const handleAspectChange = useCallback((aspect: number) => {
    if (!Number.isFinite(aspect) || aspect <= 0) return
    const current = stateRef.current
    if (current.aspect !== null && Math.abs(current.aspect - aspect) < 1e-6)
      return
    onStateChangeRef.current({ ...current, aspect })
  }, [])

  const resetCrop = useCallback(() => {
    const natural = naturalSizeRef.current
    const full = natural
      ? createFullCropState(natural.width, natural.height)
      : createFullCropState()
    onStateChangeRef.current(full)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
  }, [])

  return {
    sourceUrl,
    naturalSize,
    aspect: effectiveAspect,
    crop,
    zoom,
    rotation: state.rotation,
    initialPercentages,
    previewState: state,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    setCrop,
    setZoom,
    handleMediaLoaded,
    handleCropComplete,
    handleRotationChange,
    handleAspectChange,
    resetCrop,
  }
}
