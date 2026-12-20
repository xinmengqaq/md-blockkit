import type { ImageDraft } from '@/images/types'
import type { ColorSwatches } from './colorSwatches'
import type { EditorEvent, EditorShortcut } from './api/types'

export type FileValidatePurpose = 'image' | 'markdown'

export type FileValidateAction = 'insert' | 'replace' | 'import'

export type FileValidateRequest = {
  file: File
  purpose: FileValidatePurpose
  action: FileValidateAction
}

export type FileValidateDecision =
  | boolean
  | {
      allowed: boolean
      reason?: string
    }

export type ValidateFile = (
  request: FileValidateRequest,
) => FileValidateDecision | Promise<FileValidateDecision>

export type EditorMode = 'edit' | 'read'

export type DocumentEditorProps = {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
  disabled?: boolean
  mode?: EditorMode
  defaultMode?: EditorMode
  onModeChange?: (mode: EditorMode) => void
  showModeToggle?: boolean
  legacyPaste?: boolean
  legacyImageFlow?: boolean
  placeholder?: string
  minHeight?: number
  className?: string
  colorSwatches?: ColorSwatches
  lockPageScroll?: boolean
  portalContainer?: HTMLElement | null
  onRequestLink?: () => string | null | Promise<string | null>
  onSaveShortcut?: () => void
  imageDrafts?: ReadonlyMap<string, ImageDraft>
  onImageDraftCreate?: (draft: ImageDraft) => void
  onImageDraftRelease?: (previewUrl: string) => void
  validateFile?: ValidateFile
  onEditorEvent?: (event: EditorEvent) => void
  onCaretDecorationEnd?: (reason: 'invalid' | 'no-space') => void
  shortcuts?: EditorShortcut[]
  showShortcutMenu?: boolean
}
