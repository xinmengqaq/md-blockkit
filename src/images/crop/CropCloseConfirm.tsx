import { text } from '@/text'
import { Button, Modal } from '@/ui'

type CropCloseConfirmProps = {
  onContinue: () => void
  onDiscard: () => void
}

export const CropCloseConfirm = ({
  onContinue,
  onDiscard,
}: CropCloseConfirmProps) => (
  <Modal
    open
    title={text.image.cropCloseTitle}
    onClose={onContinue}
    panelClassName="image-crop-confirm-modal"
    footer={
      <>
        <Button
          data-modal-initial-focus
          onClick={onContinue}
          variant="secondary"
        >
          {text.image.cropCloseContinue}
        </Button>
        <Button onClick={onDiscard} variant="danger">
          {text.image.cropCloseDiscard}
        </Button>
      </>
    }
  >
    <p className="image-crop-dialog__close-copy">
      {text.image.cropCloseCopy}
    </p>
  </Modal>
)
