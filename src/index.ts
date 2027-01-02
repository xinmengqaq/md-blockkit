import './styles/variables.css'
import './styles/syntax-highlight.css'

export { DocumentEditor } from './editor/index'
export type {
  CodeLanguageMenuDecoration,
  CodeLanguageMenuOption,
  DocumentEditorHandle,
  DocumentEditorProps,
  EditorExtension,
  EditorAction,
  EditorActionContext,
  EditorActionMenu,
  EditorBlockInfo,
  EditorBlockInput,
  EditorBlockRef,
  EditorFocusTarget,
  EditorInsertionTarget,
  EditorBlockType,
  EditorDocumentBlock,
  EditorDocumentSnapshot,
  EditorEvent,
  EditorMode,
  EditorScrollToHeadingOptions,
  EditorSelectionSnapshot,
  EditorSelectionToken,
  EditorShortcut,
  EditorShortcutContext,
  EditorShortcutInfo,
  FileValidateAction,
  FileValidateDecision,
  FileValidatePurpose,
  FileValidateRequest,
  ValidateFile,
} from './editor/index'
export type { ImageDraft } from './images/types'
export {
  createImageDraft,
  getImageDraftUrl,
  releaseAllImageDrafts,
  releaseImageDraft,
} from './images/drafts'
// 编辑器内部动画用的同一份实例。宿主据此做滚动联动、调 ticker 等全局设置，
// ScrollTrigger 从 'gsap/ScrollTrigger' 取，注册到同一实例上即可共用时钟
export { gsap } from './gsap'

export type { EditorExtensionEntry } from './markdown/extensions'
