import { OverlayContext } from '@/ui/overlay'
import { forwardRef, useCallback, useImperativeHandle, useState } from 'react'

import { BlockEditorSurface } from './layout/BlockEditorSurface'
import { EditorImageDialogs } from './interactions/EditorImageDialogs'
import { ColorSwatchesContext, resolveColorSwatches } from './colorSwatches'
import { useBlockEditorInteractions } from './useBlockEditorInteractions'
import { useEditorApi } from './api/useEditorApi'
import { useEditorImageUpload } from './interactions/useEditorImageUpload'
import { useImageDraftReferences } from './interactions/useImageDraftReferences'
import { useBlockEditorModel } from './useBlockEditorModel'
import { text } from '@/text'
import type { ImageDraft } from '@/images/types'
import type { DocumentEditorHandle } from './api/types'
import type { DocumentEditorProps, EditorMode } from './types'
import './styles/index.css'

const EMPTY_IMAGE_DRAFTS: ReadonlyMap<string, ImageDraft> = new Map()

export const DocumentEditor = forwardRef<DocumentEditorHandle, DocumentEditorProps>(({
  value,
  onChange,
  readOnly = false,
  disabled = false,
  mode,
  defaultMode = 'edit',
  onModeChange,
  showModeToggle = false,
  legacyPaste = false,
  legacyImageFlow = false,
  placeholder = '输入正文',
  minHeight,
  className,
  colorSwatches,
  onSaveShortcut,
  onRequestLink,
  portalContainer,
  lockPageScroll,
  imageDrafts = EMPTY_IMAGE_DRAFTS,
  onImageDraftCreate,
  onImageDraftRelease,
  validateFile,
  onEditorEvent,
}: DocumentEditorProps, ref) => {
  const [internalMode, setInternalMode] = useState<EditorMode>(defaultMode)
  const activeMode = mode ?? internalMode
  const readingMode = activeMode === 'read'
  const effectiveReadOnly = readOnly || readingMode
  const requestMode = useCallback(
    (nextMode: EditorMode) => {
      if (mode === undefined) setInternalMode(nextMode)
      onModeChange?.(nextMode)
    },
    [mode, onModeChange],
  )
  const toggleMode = useCallback(() => {
    requestMode(readingMode ? 'edit' : 'read')
  }, [readingMode, requestMode])
  const model = useBlockEditorModel(value, onChange, disabled)
  const editorApi = useEditorApi({
    model,
    value,
    mode: activeMode,
    readOnly,
    disabled,
    onEditorEvent,
  })
  useImperativeHandle(ref, () => editorApi)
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
    readOnly: effectiveReadOnly,
    disabled,
    legacyImageFlow,
    validateFile,
    onDraftCreate: onImageDraftCreate,
    trackDraftUrl: imageDraftReferences.trackUrl,
  })
  const interactions = useBlockEditorInteractions(
    model,
    effectiveReadOnly,
    disabled,
    legacyPaste,
    legacyImageFlow,
    onSaveShortcut,
    {
      onRequestLink,
      pasteImages: imageUpload.pasteImageFiles,
      onImagePasteRejected: () =>
        imageUpload.setError(text.image.legacyPasteRejected),
      imageUpload,
    },
  )

  return (
    <OverlayContext.Provider value={{ portalContainer, lockPageScroll }}>
    <ColorSwatchesContext.Provider
      value={resolveColorSwatches(colorSwatches)}
    >
      <BlockEditorSurface
        className={className}
        disabled={disabled}
        hostReadOnly={readOnly}
        imageUpload={imageUpload}
        interactions={interactions}
        minHeight={minHeight}
        model={model}
        onToggleMode={toggleMode}
        placeholder={placeholder}
        readOnly={effectiveReadOnly}
        readingMode={readingMode}
        retainImageUrl={imageDraftReferences.retainUrl}
        showModeToggle={showModeToggle && !readOnly}
        validateFile={validateFile}
      />
      <EditorImageDialogs
        disabled={disabled}
        imageUpload={imageUpload}
        retainImageUrl={imageDraftReferences.retainUrl}
      />
    </ColorSwatchesContext.Provider>
    </OverlayContext.Provider>
  )
})

DocumentEditor.displayName = 'DocumentEditor'
