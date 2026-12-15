import { BlockEditorSurface } from './layout/BlockEditorSurface'
import { EditorImageDialogs } from './interactions/EditorImageDialogs'
import { ColorSwatchesContext, resolveColorSwatches } from './colorSwatches'
import { useBlockEditorInteractions } from './useBlockEditorInteractions'
import { useEditorImageUpload } from './interactions/useEditorImageUpload'
import { useBlockEditorModel } from './useBlockEditorModel'
import type { DocumentEditorProps } from './types'
import './styles/index.css'

export const DocumentEditor = ({
  value,
  onChange,
  readOnly = false,
  disabled = false,
  legacyPaste = false,
  placeholder = '输入正文',
  className,
  colorSwatches,
  onSaveShortcut,
  imageDrafts = new Map(),
  onImageDraftCreate,
  onImageDraftRelease,
}: DocumentEditorProps) => {
  const model = useBlockEditorModel(value, onChange, disabled)
  const imageUpload = useEditorImageUpload({
    model,
    imageDrafts,
    disabled,
    onDraftCreate: onImageDraftCreate,
    onDraftRelease: onImageDraftRelease,
  })
  const interactions = useBlockEditorInteractions(
    model,
    readOnly,
    disabled,
    legacyPaste,
    onSaveShortcut,
    () => imageUpload.setError('不支持粘贴图片，请使用“上传图片”按钮'),
  )

  return (
    <ColorSwatchesContext.Provider value={resolveColorSwatches(colorSwatches)}>
      <BlockEditorSurface
        className={className}
        disabled={disabled}
        imageUpload={imageUpload}
        interactions={interactions}
        model={model}
        placeholder={placeholder}
        readOnly={readOnly}
      />
      <EditorImageDialogs disabled={disabled} imageUpload={imageUpload} />
    </ColorSwatchesContext.Provider>
  )
}
