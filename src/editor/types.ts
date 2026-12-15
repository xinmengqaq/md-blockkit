import type { ImageDraft } from '@/images/types'
import type { ColorSwatches } from './colorSwatches'

export type DocumentEditorProps = {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
  disabled?: boolean
  legacyPaste?: boolean
  placeholder?: string
  className?: string
  colorSwatches?: ColorSwatches
  onSaveShortcut?: () => void
  imageDrafts?: ReadonlyMap<string, ImageDraft>
  onImageDraftCreate?: (draft: ImageDraft) => void
  onImageDraftRelease?: (previewUrl: string) => void
}
