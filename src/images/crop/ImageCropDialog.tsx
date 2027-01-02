import { Check } from 'lucide-react'
import { useState } from 'react'
import Cropper from 'react-easy-crop'
import 'react-easy-crop/react-easy-crop.css'

import { text } from '@/text'
import { Button, Modal } from '@/ui'

import { CropCloseConfirm } from './CropCloseConfirm'
import { CropSidebar } from './CropSidebar'
import type { ImageCropState } from './cropState'
import { useImageCropSession } from './useImageCropSession'
import './imageCropDialog.css'

type ImageCropDialogProps = {
  open: boolean
  file: File | null
  state: ImageCropState
  onStateChange: (state: ImageCropState) => void
  onNaturalSize?: (size: { width: number; height: number }) => void
  onClose: () => void
  onApply: () => void
  applying?: boolean
  error?: string | null
  sourceUrl?: string | null
  confirmOnClose?: boolean
  notice?: string | null
}

export const ImageCropDialog = ({
  open,
  file,
  state,
  onStateChange,
  onNaturalSize,
  onClose,
  onApply,
  applying = false,
  error = null,
  sourceUrl,
  confirmOnClose = false,
  notice = null,
}: ImageCropDialogProps) => {
  const session = useImageCropSession({
    open,
    file,
    state,
    onStateChange,
    onNaturalSize,
    sourceUrl,
  })
  const [confirmingClose, setConfirmingClose] = useState(false)

  if (!open || !file) return null

  const requestClose = () => {
    if (confirmOnClose && !applying) {
      setConfirmingClose(true)
      return
    }
    onClose()
  }

  if (confirmingClose) {
    return (
      <CropCloseConfirm
        onContinue={() => setConfirmingClose(false)}
        onDiscard={onClose}
      />
    )
  }

  return (
    <Modal
      open
      title={text.image.cropDialogTitle}
      onClose={requestClose}
      panelClassName="image-crop-modal"
      footer={
        <>
          <Button
            disabled={false}
            onClick={requestClose}
            variant="secondary"
          >
            {text.image.cropDialogCancel}
          </Button>
          <Button
            icon={<Check />}
            loading={applying}
            onClick={onApply}
          >
            {text.image.cropDialogApply}
          </Button>
        </>
      }
    >
      <div className="image-crop-dialog">
        {notice ? (
          <p className="image-crop-dialog__notice">{notice}</p>
        ) : null}
        <div className="image-crop-dialog__workspace">
          <div
            className="image-crop-dialog__canvas"
            aria-label={text.image.cropCanvasLabel}
          >
            {session.sourceUrl ? (
              <Cropper
                key={state.aspect === null ? 'pending' : 'ready'}
                aspect={session.aspect}
                crop={session.crop}
                cropShape="rect"
                disableAutomaticStylesInjection
                image={session.sourceUrl}
                initialCroppedAreaPercentages={
                  session.initialPercentages ?? undefined
                }
                maxZoom={session.maxZoom}
                minZoom={session.minZoom}
                onCropChange={session.setCrop}
                onCropComplete={session.handleCropComplete}
                onMediaLoaded={session.handleMediaLoaded}
                onRotationChange={session.handleRotationChange}
                onZoomChange={session.setZoom}
                rotation={session.rotation}
                showGrid={false}
                zoom={session.zoom}
              />
            ) : null}
          </div>
          <CropSidebar
            aspect={session.aspect}
            error={error}
            naturalSize={session.naturalSize}
            onAspectChange={session.handleAspectChange}
            onReset={session.resetCrop}
            onRotationChange={session.handleRotationChange}
            onZoomChange={session.setZoom}
            previewSource={session.previewState.rect ? session.sourceUrl : null}
            previewState={session.previewState}
            rotation={session.rotation}
            zoom={session.zoom}
          />
        </div>
      </div>
    </Modal>
  )
}
