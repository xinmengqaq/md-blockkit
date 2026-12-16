import { getRotatedLayout, type ImageCropState } from './cropState'

type CropPreviewProps = {
  src: string | null
  alt: string
  state: ImageCropState
  naturalSize: { width: number; height: number } | null
}

export const CropPreview = ({
  src,
  alt,
  state,
  naturalSize,
}: CropPreviewProps) => {
  if (!src) return null
  if (!naturalSize) {
    return <img className="image-crop-dialog__preview-image" src={src} alt={alt} />
  }
  const layout = getRotatedLayout(
    naturalSize.width,
    naturalSize.height,
    state.rotation,
  )
  const previewAspect =
    state.aspect ??
    (state.rect.width * layout.aspectRatio) / state.rect.height
  const { rect } = state
  return (
    <div
      className="image-crop-dialog__preview-canvas"
      style={{ aspectRatio: previewAspect }}
    >
      <div
        className="image-crop-dialog__preview-rotated"
        style={{
          width: `${100 / rect.width}%`,
          height: `${100 / rect.height}%`,
          left: `${(-rect.x / rect.width) * 100}%`,
          top: `${(-rect.y / rect.height) * 100}%`,
        }}
      >
        <div
          className="image-crop-dialog__preview-image-wrap"
          style={{ aspectRatio: layout.aspectRatio }}
        >
          <img
            className="image-crop-dialog__preview-image"
            src={src}
            alt={alt}
            draggable={false}
            style={{
              width: `${layout.imageWidthPercent}%`,
              height: `${layout.imageHeightPercent}%`,
              transform: `translate(-50%, -50%) rotate(${state.rotation}deg)`,
            }}
          />
        </div>
      </div>
    </div>
  )
}
