import type { ReactNode } from 'react'

import type { ImageDraft } from '@/images/types'
import type { ColorSwatches } from './colorSwatches'
import type { EditorExtensionEntry } from '@/markdown/extensions'
import type {
  EditorAction,
  EditorBlockInfo,
  DocumentEditorHandle,
  EditorEvent,
  EditorShortcut,
} from './api/types'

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

export type CodeLanguageMenuOption = {
  /** 写回代码块的语言值；空字符串表示纯文本（清除语言） */
  value: string
  /** 面向用户的显示名称，例如 TypeScript；未知语言保留原值 */
  label: string
  /** 是否为当前代码块正在使用的语言 */
  selected: boolean
}

export type CodeLanguageMenuDecoration = {
  /** 追加到语言触发器按钮的类名 */
  triggerClassName?: string
  /** 追加到语言下拉面板根节点的类名 */
  menuClassName?: string
  /** 追加到每个语言选项的类名，可按选项返回 */
  optionClassName?: string | ((option: CodeLanguageMenuOption) => string)
  /** 在选项名称后渲染装饰内容；返回 null / undefined / false 时不占位 */
  renderOptionDecoration?: (option: CodeLanguageMenuOption) => ReactNode
}

export type EditorExtension = {
  name: string
  label: string
  icon?: ReactNode
  hideFromMenu?: boolean
  create?: () => string
  render: (props: {
    data: string
    readOnly: boolean
    update: (data: string) => void
  }) => ReactNode
}

export type DocumentEditorProps = {
  /** 切换同内容文档时也重置历史和所有异步目标。 */
  documentKey?: string | number
  actions?: readonly EditorAction[]
  renderBlock?: (
    block: EditorBlockInfo,
    content: ReactNode,
    readOnly: boolean,
    editor: DocumentEditorHandle,
  ) => ReactNode
  extensions?: readonly EditorExtension[]
  extensionEntries?: readonly EditorExtensionEntry[]
  onExtensionChange?: (
    entries: EditorExtensionEntry[],
    markdown: string,
  ) => void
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
  /** 启用编辑器内查找和替换，默认不接管浏览器查找。 */
  enableSearch?: boolean
  /** 空块首字输入 `/` 时显示块类型选择菜单，默认关闭 */
  showSlashMenu?: boolean
  /** 代码块语言下拉栏的宿主装饰；不传时保持默认结构与样式 */
  codeLanguageMenuDecoration?: CodeLanguageMenuDecoration
}
