import { Check, ImageOff } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CropCloseConfirm } from '@/images/crop/CropCloseConfirm'
import { formatFileSize } from '@/images/crop/cropConfig'
import { useEditorFeatureState } from '@/lazy/useEditorFeature'
import { text } from '@/text'
import { Button, Modal, Toast } from '@/ui'

import type { EditorImageUpload } from './useEditorImageUpload'

type EditorImageDialogsProps = {
  disabled: boolean
  imageUpload: EditorImageUpload
  retainImageUrl?: (previewUrl: string) => () => void
}

type LegacyGifDialogProps = {
  file: File
  previewUrl: string
  onConfirm: () => void
  onCancel: () => void
}

const LegacyGifDialog = ({
  file,
  previewUrl,
  onConfirm,
  onCancel,
}: LegacyGifDialogProps) => {
  const [confirmingClose, setConfirmingClose] = useState(false)
  const requestClose = () => setConfirmingClose(true)

  if (confirmingClose) {
    return (
      <CropCloseConfirm
        onContinue={() => setConfirmingClose(false)}
        onDiscard={onCancel}
      />
    )
  }

  return (
    <Modal
      open
      title={text.image.gifConfirmTitle}
      onClose={requestClose}
      panelClassName="image-crop-modal"
      footer={
        <>
          <Button onClick={requestClose} variant="secondary">
            {text.image.cropDialogCancel}
          </Button>
          <Button icon={<Check />} onClick={onConfirm}>
            {text.image.gifConfirmButton}
          </Button>
        </>
      }
    >
      <div className="image-crop-dialog image-crop-dialog--gif">
        <div className="image-crop-dialog__gif-preview">
          <img src={previewUrl} alt={text.image.gifPreviewAlt} />
        </div>
        <dl className="image-crop-dialog__file-info">
          <div>
            <dt>{text.image.cropFileName}</dt>
            <dd title={file.name}>{file.name}</dd>
          </div>
          <div>
            <dt>{text.image.cropFileType}</dt>
            <dd>{file.type || 'image/gif'}</dd>
          </div>
          <div>
            <dt>{text.image.cropFileSize}</dt>
            <dd>{formatFileSize(file.size)}</dd>
          </div>
        </dl>
      </div>
    </Modal>
  )
}

export const EditorImageDialogs = ({
  disabled,
  imageUpload,
  retainImageUrl,
}: EditorImageDialogsProps) => {
  const removeBlock = imageUpload.removeBlock
  const [toastSignal, setToastSignal] = useState(0)

  useEffect(() => {
    if (imageUpload.error) setToastSignal((signal) => signal + 1)
  }, [imageUpload.error])

  useEffect(() => {
    if (!removeBlock?.url || !retainImageUrl) return
    return retainImageUrl(removeBlock.url)
  }, [removeBlock?.url, retainImageUrl])

  const { cancelPicker, fileInputRef, inlineCrop, legacyCropModal } =
    imageUpload
  const cropDialogOpen = Boolean(legacyCropModal || inlineCrop?.modalOpen)
  const cropDialog = useEditorFeatureState('image-crop', cropDialogOpen)
  const cropDialogModule = cropDialog.module
  const closeCropLoadError = () => {
    if (legacyCropModal) imageUpload.closeLegacyCropModal()
    if (inlineCrop?.modalOpen) {
      if (inlineCrop.applying) {
        imageUpload.cancelInlineCrop(inlineCrop.blockId)
      } else {
        imageUpload.closeInlineCropModal(inlineCrop.blockId)
      }
    }
  }
  useEffect(() => {
    const input = fileInputRef.current
    if (!input) return
    const handleCancel = () => cancelPicker()
    input.addEventListener('cancel', handleCancel)
    return () => input.removeEventListener('cancel', handleCancel)
  }, [cancelPicker, fileInputRef])

  return (
    <>
      <input
        ref={imageUpload.fileInputRef}
        accept={imageUpload.accept}
        aria-hidden="true"
        className="block-editor__visually-hidden"
        disabled={disabled}
        multiple={imageUpload.multiple}
        onChange={imageUpload.selectFile}
        tabIndex={-1}
        type="file"
      />
      <Toast
        duration={5000}
        message={imageUpload.error}
        signal={toastSignal}
        type="error"
      />
      {legacyCropModal && cropDialogModule ? (
        <cropDialogModule.ImageCropDialog
          key={legacyCropModal.id}
          open
          applying={legacyCropModal.applying}
          confirmOnClose
          error={legacyCropModal.error}
          file={legacyCropModal.file}
          sourceUrl={legacyCropModal.sourceUrl}
          state={legacyCropModal.state}
          onApply={() => void imageUpload.applyLegacyCrop()}
          onClose={imageUpload.closeLegacyCropModal}
          onNaturalSize={imageUpload.reportLegacyCropNaturalSize}
          onStateChange={imageUpload.updateLegacyCropState}
        />
      ) : null}
      {imageUpload.legacyGifModal ? (
        <LegacyGifDialog
          key={imageUpload.legacyGifModal.id}
          file={imageUpload.legacyGifModal.file}
          previewUrl={imageUpload.legacyGifModal.previewUrl}
          onCancel={imageUpload.cancelLegacyGif}
          onConfirm={imageUpload.confirmLegacyGif}
        />
      ) : null}
      {inlineCrop?.modalOpen && cropDialogModule ? (
        <cropDialogModule.ImageCropDialog
          key={`inline-${inlineCrop.blockId}-${inlineCrop.sourceUrl}`}
          open
          applying={inlineCrop.applying}
          error={inlineCrop.error}
          file={inlineCrop.sourceFile}
          notice={inlineCrop.remoteOnly ? text.image.cropRemoteOnly : null}
          sourceUrl={inlineCrop.sourceUrl}
          state={inlineCrop.state}
          onApply={() => void imageUpload.applyInlineCrop(inlineCrop.blockId)}
          onClose={() => {
            if (inlineCrop.applying) {
              imageUpload.cancelInlineCrop(inlineCrop.blockId)
            } else {
              imageUpload.closeInlineCropModal(inlineCrop.blockId)
            }
          }}
          onNaturalSize={(size) =>
            imageUpload.reportInlineCropNaturalSize(inlineCrop.blockId, size)
          }
          onStateChange={(state) =>
            imageUpload.updateInlineCropState(inlineCrop.blockId, state)
          }
        />
      ) : null}
      {cropDialogOpen && cropDialog.status === 'error' ? (
        <Modal
          open
          title={text.image.cropDialogTitle}
          onClose={() => closeCropLoadError()}
          footer={
            <>
              <Button onClick={() => closeCropLoadError()} variant="secondary">
                {text.image.cropDialogCancel}
              </Button>
              <Button onClick={cropDialog.retry}>{text.lazyBlock.retry}</Button>
            </>
          }
        >
          <p className="image-crop-dialog__notice" role="alert">
            {text.image.cropLoadFailed}
          </p>
        </Modal>
      ) : null}
      <Modal
        open={Boolean(removeBlock) && !disabled}
        title={text.image.removeDialogTitle}
        onClose={() => imageUpload.setRemoveBlock(null)}
        footer={
          <>
            <Button
              onClick={() => imageUpload.setRemoveBlock(null)}
              variant="secondary"
            >
              {text.image.removeDialogCancel}
            </Button>
            <Button
              disabled={disabled}
              onClick={imageUpload.confirmRemove}
              variant="danger"
            >
              {text.image.removeDialogConfirm}
            </Button>
          </>
        }
      >
        <div className="block-editor__image-remove-dialog">
          {removeBlock?.url ? (
            <img src={removeBlock.url} alt={removeBlock.alt ?? ''} />
          ) : (
            <div className="block-editor__image-placeholder">
              <ImageOff aria-hidden="true" />
              <span>{text.image.removeDialogPreviewFailed}</span>
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}
