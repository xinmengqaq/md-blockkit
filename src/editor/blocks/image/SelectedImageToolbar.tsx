import type { ImageBlock, TextAlign } from '@/model/types'
import type { EditorImageUpload } from '../../interactions/useEditorImageUpload'
import { ImageToolbar } from './ImageToolbar'

type SelectedImageToolbarProps = {
  anchor: HTMLElement
  block: ImageBlock
  disabled: boolean
  imageUpload: EditorImageUpload
  onAlignChange: (align: TextAlign) => void
  onAltChange: (alt: string) => void
  onWidthChange: (width: number) => void
  onClose: () => void
}

export const SelectedImageToolbar = ({
  anchor,
  block,
  disabled,
  imageUpload,
  onAlignChange,
  onAltChange,
  onWidthChange,
  onClose,
}: SelectedImageToolbarProps) => (
  <ImageToolbar
    anchor={anchor}
    block={block}
    disabled={disabled}
    draft={imageUpload.getDraft(block.url)}
    preparingCrop={imageUpload.preparingCrop}
    onAlignChange={onAlignChange}
    onAltChange={onAltChange}
    onWidthChange={onWidthChange}
    onClose={onClose}
    onRecrop={() => void imageUpload.recrop(block)}
    onRemove={() => imageUpload.setRemoveBlock(block)}
    onReplace={() => imageUpload.openReplace(block.id)}
  />
)
