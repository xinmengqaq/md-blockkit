export type EditorFeature =
  | 'code-highlight'
  | 'markdown-import'
  | 'image-crop'
  | 'image-viewer'
  | 'floating-overlays'
  | 'code-block'
  | 'table-block'
  | 'image-block'
  | 'image-upload'

export type EditorFeaturePreloadResult = {
  loaded: EditorFeature[]
  failed: EditorFeature[]
}

const EDITOR_FEATURES: readonly EditorFeature[] = [
  'code-highlight',
  'markdown-import',
  'image-crop',
  'image-viewer',
  'floating-overlays',
  'code-block',
  'table-block',
  'image-block',
  'image-upload',
]

export const isEditorFeature = (value: unknown): value is EditorFeature =>
  typeof value === 'string' &&
  EDITOR_FEATURES.includes(value as EditorFeature)
