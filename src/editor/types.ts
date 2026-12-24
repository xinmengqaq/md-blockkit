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
  /** 表格整体宽度：数字按 px，字符串按 CSS 长度，默认 '100%'。
   * 动态列宽表格把它作为最小宽度，内容超出时内部横向滚动。 */
  tableWidth?: number | string
  /** 表格区域最大高度（px），超出后内部纵向滚动，默认不限制 */
  tableMaxHeight?: number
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
  /** 空块首字输入 `/` 时显示块类型选择菜单，默认关闭 */
  showSlashMenu?: boolean
}
