export type CropRect = {
  x: number
  y: number
  width: number
  height: number
}

export type CropArea = CropRect

export type ImageCropState = {
  // 相对于旋转后图片外接矩形的归一化裁剪框
  rect: CropRect
  rotation: number
  // 输出裁剪框宽高比；原图比例尚未读取时为 null
  aspect: number | null
}

export const FULL_CROP_RECT: CropRect = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
}

const STATE_EPSILON = 5e-4

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

export const getRotatedSize = (
  width: number,
  height: number,
  rotation: number,
): { width: number; height: number } => {
  const radians = (rotation * Math.PI) / 180
  return {
    width:
      Math.abs(Math.cos(radians) * width) +
      Math.abs(Math.sin(radians) * height),
    height:
      Math.abs(Math.sin(radians) * width) +
      Math.abs(Math.cos(radians) * height),
  }
}

export const getRotatedLayout = (
  naturalWidth: number,
  naturalHeight: number,
  rotation: number,
) => {
  const rotated = getRotatedSize(naturalWidth, naturalHeight, rotation)
  return {
    aspectRatio: rotated.width / rotated.height,
    imageWidthPercent: (naturalWidth / rotated.width) * 100,
    imageHeightPercent: (naturalHeight / rotated.height) * 100,
  }
}

export const createFullCropState = (
  naturalWidth?: number,
  naturalHeight?: number,
): ImageCropState => ({
  rect: { ...FULL_CROP_RECT },
  rotation: 0,
  aspect:
    naturalWidth && naturalHeight && naturalWidth > 0 && naturalHeight > 0
      ? naturalWidth / naturalHeight
      : null,
})

export const isFullRect = (rect: CropRect) =>
  rect.x <= STATE_EPSILON &&
  rect.y <= STATE_EPSILON &&
  Math.abs(rect.width - 1) <= STATE_EPSILON &&
  Math.abs(rect.height - 1) <= STATE_EPSILON

export const isFullOriginalCropState = (
  state: ImageCropState,
  naturalWidth: number,
  naturalHeight: number,
) =>
  Math.abs(state.rotation) <= 0.01 &&
  isFullRect(state.rect) &&
  state.aspect !== null &&
  naturalWidth > 0 &&
  naturalHeight > 0 &&
  Math.abs(state.aspect - naturalWidth / naturalHeight) <= STATE_EPSILON

export const normalizeCropRect = (rect: CropRect): CropRect => {
  const width = clamp(rect.width, 0.001, 1)
  const height = clamp(rect.height, 0.001, 1)
  return {
    x: clamp(rect.x, 0, 1 - width),
    y: clamp(rect.y, 0, 1 - height),
    width,
    height,
  }
}

export const updateCropRect = (
  state: ImageCropState,
  rect: CropRect,
  naturalWidth?: number,
  naturalHeight?: number,
): ImageCropState => {
  const nextRect = normalizeCropRect(rect)
  let aspect = state.aspect
  if (naturalWidth && naturalHeight) {
    const rotated = getRotatedSize(naturalWidth, naturalHeight, state.rotation)
    if (rotated.width > 0 && rotated.height > 0) {
      aspect =
        (nextRect.width * rotated.width) / (nextRect.height * rotated.height)
    }
  }
  return { ...state, rect: nextRect, aspect }
}

export const cropStatesEqual = (
  first: ImageCropState,
  second: ImageCropState,
) => {
  if (Math.abs(first.rotation - second.rotation) > 0.01) return false
  if (first.aspect === null || second.aspect === null) {
    if (first.aspect !== second.aspect) return false
  } else if (Math.abs(first.aspect - second.aspect) > STATE_EPSILON) {
    return false
  }
  return (
    Math.abs(first.rect.x - second.rect.x) <= STATE_EPSILON &&
    Math.abs(first.rect.y - second.rect.y) <= STATE_EPSILON &&
    Math.abs(first.rect.width - second.rect.width) <= STATE_EPSILON &&
    Math.abs(first.rect.height - second.rect.height) <= STATE_EPSILON
  )
}

export const cropStateToPercentages = (state: ImageCropState): CropArea => ({
  x: state.rect.x * 100,
  y: state.rect.y * 100,
  width: state.rect.width * 100,
  height: state.rect.height * 100,
})

export const cropStateToPixels = (
  state: ImageCropState,
  naturalWidth: number,
  naturalHeight: number,
): CropArea => {
  const rotated = getRotatedSize(naturalWidth, naturalHeight, state.rotation)
  const round = (value: number) => Math.round(value)
  const x = clamp(round(state.rect.x * rotated.width), 0, Math.max(0, rotated.width - 1))
  const y = clamp(round(state.rect.y * rotated.height), 0, Math.max(0, rotated.height - 1))
  const width = clamp(
    round(state.rect.width * rotated.width),
    1,
    Math.max(1, rotated.width - x),
  )
  const height = clamp(
    round(state.rect.height * rotated.height),
    1,
    Math.max(1, rotated.height - y),
  )
  return { x, y, width, height }
}

export const pixelsToCropState = (
  pixels: CropArea,
  naturalWidth: number,
  naturalHeight: number,
  rotation: number,
  aspect?: number,
): ImageCropState => {
  const rotated = getRotatedSize(naturalWidth, naturalHeight, rotation)
  const width = rotated.width || 1
  const height = rotated.height || 1
  const rect = normalizeCropRect({
    x: pixels.x / width,
    y: pixels.y / height,
    width: pixels.width / width,
    height: pixels.height / height,
  })
  return {
    rect,
    rotation,
    aspect:
      aspect ??
      (pixels.height > 0 ? pixels.width / pixels.height : width / height),
  }
}
