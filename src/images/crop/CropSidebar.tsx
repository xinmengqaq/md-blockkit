import { FileImage, RotateCcw, RotateCw, ZoomIn } from 'lucide-react'

import { text } from '@/text'
import { Button } from '@/ui'

import { CropPreview } from './CropPreview'
import type { ImageCropState } from './cropState'

const MIN_ASPECT = 0.01
const MAX_ASPECT = 100

type CropSidebarProps = {
  aspect: number
  zoom: number
  rotation: number
  previewSource: string | null
  previewState: ImageCropState
  naturalSize: { width: number; height: number } | null
  error: string | null
  onZoomChange: (zoom: number) => void
  onRotationChange: (rotation: number) => void
  onAspectChange: (aspect: number) => void
  onReset: () => void
}

export const CropSidebar = ({
  aspect,
  zoom,
  rotation,
  previewSource,
  previewState,
  naturalSize,
  error,
  onZoomChange,
  onRotationChange,
  onAspectChange,
  onReset,
}: CropSidebarProps) => (
  <aside
    className="image-crop-dialog__sidebar"
    aria-label={text.image.cropSidebarLabel}
  >
    <div className="image-crop-dialog__controls">
      <label className="image-crop-dialog__control">
        <span>
          <ZoomIn aria-hidden="true" /> {text.image.cropZoomLabel}
          <output>{Math.round(zoom * 100)}%</output>
        </span>
        <input
          aria-label={text.image.cropZoomLabel}
          max="10"
          min="1"
          onChange={(event) => onZoomChange(Number(event.target.value))}
          step="0.01"
          type="range"
          value={zoom}
        />
      </label>
      <label className="image-crop-dialog__control">
        <span>
          <RotateCw aria-hidden="true" /> {text.image.cropRotationLabel}
          <output>{rotation}°</output>
        </span>
        <input
          aria-label={text.image.cropRotationLabel}
          max="180"
          min="-180"
          onChange={(event) => onRotationChange(Number(event.target.value))}
          step="1"
          type="range"
          value={rotation}
        />
      </label>
      <label className="image-crop-dialog__control">
        <span>
          <FileImage aria-hidden="true" /> {text.image.cropAspectLabel}
          <output>{aspect.toFixed(2)}:1</output>
        </span>
        <input
          aria-label="正文图片比例"
          max={MAX_ASPECT}
          min={MIN_ASPECT}
          onChange={(event) => onAspectChange(Number(event.target.value))}
          step="0.01"
          type="range"
          value={Math.min(Math.max(aspect, MIN_ASPECT), MAX_ASPECT)}
        />
      </label>
      <Button icon={<RotateCcw />} onClick={onReset} variant="secondary">
        {text.image.cropDialogReset}
      </Button>
    </div>
    <div className="image-crop-dialog__preview-section">
      <span className="image-crop-dialog__preview-title">
        {text.image.cropPreviewTitle}
      </span>
      <div className="image-crop-dialog__preview image-crop-dialog__preview--content">
        <CropPreview
          src={previewSource}
          alt={text.image.cropPreviewAlt}
          state={previewState}
          naturalSize={naturalSize}
        />
      </div>
      {error ? <p className="image-crop-dialog__error">{error}</p> : null}
    </div>
  </aside>
)
