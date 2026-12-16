import { BlockEditorSurface } from './layout/BlockEditorSurface'
import { EditorImageDialogs } from './interactions/EditorImageDialogs'
import { ColorSwatchesContext, resolveColorSwatches } from './colorSwatches'
import { useBlockEditorInteractions } from './useBlockEditorInteractions'
import { useEditorImageUpload } from './interactions/useEditorImageUpload'
import { useImageDraftReferences } from './interactions/useImageDraftReferences'
import { useBlockEditorModel } from './useBlockEditorModel'
import { text } from '@/text'
import type { ImageDraft } from '@/images/types'
import type { DocumentEditorProps } from './types'
import './styles/index.css'

const EMPTY_IMAGE_DRAFTS: ReadonlyMap<string, ImageDraft> = new Map()

export const DocumentEditor = ({
  value,
  onChange,
  readOnly = false,
  disabled = false,
  legacyPaste = false,
  legacyImageFlow = false,
  placeholder = '输入正文',
  className,
  colorSwatches,
  onSaveShortcut,
  imageDrafts = EMPTY_IMAGE_DRAFTS,
  onImageDraftCreate,
  onImageDraftRelease,
  validateFile,
}: DocumentEditorProps) => {
  const model = useBlockEditorModel(value, onChange, disabled)
  const imageDraftReferences = useImageDraftReferences({
    blocks: model.blocks,
    getHistorySnapshots: model.getHistorySnapshots,
    imageDrafts,
    onDraftRelease: (previewUrl) => {
      imageUpload.forgetDraft(previewUrl)
      onImageDraftRelease?.(previewUrl)
    },
  })
  const imageUpload = useEditorImageUpload({
    model,
    imageDrafts,
    readOnly,
    disabled,
    legacyImageFlow,
    validateFile,
    onDraftCreate: onImageDraftCreate,
    trackDraftUrl: imageDraftReferences.trackUrl,
  })
  const interactions = useBlockEditorInteractions(
    model,
    readOnly,
    disabled,
    legacyPaste,
    legacyImageFlow,
    onSaveShortcut,
    {
      pasteImages: imageUpload.pasteImageFiles,
      onImagePasteRejected: () =>
        imageUpload.setError(text.image.legacyPasteRejected),
    },
  )

  return (
    <ColorSwatchesContext.Provider
      value={resolveColorSwatches(colorSwatches)}
    >
      <BlockEditorSurface
        className={className}
        disabled={disabled}
        imageUpload={imageUpload}
        interactions={interactions}
        model={model}
        placeholder={placeholder}
        readOnly={readOnly}
        retainImageUrl={imageDraftReferences.retainUrl}
        validateFile={validateFile}
      />
      <EditorImageDialogs
        disabled={disabled}
        imageUpload={imageUpload}
        retainImageUrl={imageDraftReferences.retainUrl}
      />
    </ColorSwatchesContext.Provider>
  )
}
