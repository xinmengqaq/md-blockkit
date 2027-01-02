import type { HistoryCommitOptions } from '@/model/history'
import type { ImageBlock, TextAlign } from '@/model/types'
import type { EditorImageUpload } from '../../interactions/useEditorImageUpload'
import { ImageToolbar } from './ImageToolbar'

type SelectedImageToolbarProps = {
  anchor: HTMLElement
  block: ImageBlock
  disabled: boolean
  imageUpload: EditorImageUpload
  onAlignChange: (align: TextAlign) => void
  onAltChange: (alt: string, options?: HistoryCommitOptions) => void
  onAltCancel: (initialAlt: string, historyKey: string) => void
  onBreakHistoryGroup: () => void
  onWidthChange: (width: number) => void
  onCrop: () => void
  onView: () => void
  onClose: (reason?: 'escape' | 'outside') => void
}

export const SelectedImageToolbar = ({
  anchor,
  block,
  disabled,
  imageUpload,
  onAlignChange,
  onAltChange,
  onAltCancel,
  onBreakHistoryGroup,
  onWidthChange,
  onCrop,
  onView,
  onClose,
}: SelectedImageToolbarProps) => (
  <ImageToolbar
    anchor={anchor}
    block={block}
    disabled={disabled}
    isGif={imageUpload.isGifBlock(block)}
    legacyImageFlow={imageUpload.legacyImageFlow}
    preparingCrop={imageUpload.preparingCrop}
    onAlignChange={onAlignChange}
    onAltCancel={onAltCancel}
    onAltChange={onAltChange}
    onBreakHistoryGroup={onBreakHistoryGroup}
    onClose={onClose}
    onCrop={onCrop}
    onRemove={() => imageUpload.setRemoveBlock(block)}
    onReplace={() => imageUpload.openReplace(block.id)}
    onView={onView}
    onWidthChange={onWidthChange}
  />
)
