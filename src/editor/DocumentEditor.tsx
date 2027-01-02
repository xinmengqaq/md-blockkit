import { OverlayContext } from '@/ui/overlay'
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'

import { BlockEditorSurface } from './layout/BlockEditorSurface'
import { EditorImageDialogs } from './interactions/EditorImageDialogs'
import { ColorSwatchesContext, resolveColorSwatches } from './colorSwatches'
import { CodeLanguageMenuContext } from './codeLanguageMenu'
import { useBlockEditorInteractions } from './useBlockEditorInteractions'
import { useEditorApi } from './api/useEditorApi'
import { useEditorShortcuts } from './keymap/useEditorShortcuts'
import { useEditorImageUpload } from './interactions/useEditorImageUpload'
import { useImageDraftReferences } from './interactions/useImageDraftReferences'
import { useBlockEditorModel } from './useBlockEditorModel'
import { text } from '@/text'
import type { ImageDraft } from '@/images/types'
import type { DocumentEditorHandle } from './api/types'
import type { DocumentEditorProps, EditorMode } from './types'
import './styles/index.css'

const EMPTY_IMAGE_DRAFTS: ReadonlyMap<string, ImageDraft> = new Map()

const EditorSession = forwardRef<DocumentEditorHandle, DocumentEditorProps>(({
  value,
  onChange,
  renderBlock,
  actions,
  extensions,
  extensionEntries,
  onExtensionChange,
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
  tableWidth,
  tableMaxHeight,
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
  onCaretDecorationEnd,
  shortcuts,
  showShortcutMenu = true,
  enableSearch = false,
  showSlashMenu = false,
  codeLanguageMenuDecoration,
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
  const model = useBlockEditorModel(value, onChange, disabled, {
    renderBlock, extensions, extensionEntries, onExtensionChange,
  })
  const shortcutRuntime = useEditorShortcuts({
    enableSearch,
    shortcuts,
    readOnly: effectiveReadOnly,
    disabled,
  })
  const editorApi = useEditorApi({
    model,
    value,
    mode: activeMode,
    readOnly,
    disabled,
    onEditorEvent,
    onCaretDecorationEnd,
    keymap: shortcutRuntime.keymap,
    getShortcutsCatalog: shortcutRuntime.getCatalog,
  })
  useImperativeHandle(ref, () => editorApi.handle)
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
      keymap: shortcutRuntime.keymap,
      actions,
      editor: editorApi.handle,
      onRequestLink,
      pasteImages: imageUpload.pasteImageFiles,
      onImagePasteRejected: () =>
        imageUpload.setError(text.image.legacyPasteRejected),
      imageUpload,
      showSlashMenu,
    },
  )

  const handleKeyDownCapture = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented) return
      shortcutRuntime.onKeyDownCapture(event)
      if (event.defaultPrevented) return
      interactions.editorKeyDownCapture(event)
    },
    [interactions, shortcutRuntime],
  )

  return (
    <OverlayContext.Provider value={{ portalContainer, lockPageScroll }}>
    <ColorSwatchesContext.Provider
      value={resolveColorSwatches(colorSwatches)}
    >
      <CodeLanguageMenuContext.Provider value={codeLanguageMenuDecoration}>
        <BlockEditorSurface
          className={className}
          caretDecorationRef={editorApi.caretDecorationRef}
          disabled={disabled}
          hostReadOnly={readOnly}
          imageUpload={imageUpload}
          interactions={interactions}
          minHeight={minHeight}
          tableWidth={tableWidth}
          tableMaxHeight={tableMaxHeight}
          model={model}
          onCaretDecorationAutoHide={editorApi.onCaretDecorationAutoHide}
          onKeyDownCapture={handleKeyDownCapture}
          onToggleMode={toggleMode}
          placeholder={placeholder}
          readOnly={effectiveReadOnly}
          readingMode={readingMode}
          retainImageUrl={imageDraftReferences.retainUrl}
          shortcutCatalog={shortcutRuntime.catalog}
          showModeToggle={showModeToggle && !readOnly}
          showShortcutMenu={showShortcutMenu}
          enableSearch={enableSearch}
          validateFile={validateFile}
        />
        <EditorImageDialogs
          disabled={disabled}
          imageUpload={imageUpload}
          retainImageUrl={imageDraftReferences.retainUrl}
        />
      </CodeLanguageMenuContext.Provider>
    </ColorSwatchesContext.Provider>
    </OverlayContext.Provider>
  )
})

EditorSession.displayName = 'EditorSession'

export const DocumentEditor = forwardRef<DocumentEditorHandle, DocumentEditorProps>(
  (props, ref) => <EditorSession key={props.documentKey} {...props} ref={ref} />,
)

DocumentEditor.displayName = 'DocumentEditor'
