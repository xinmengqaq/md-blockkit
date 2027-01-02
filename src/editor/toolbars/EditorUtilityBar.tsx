import { BookOpen, ImageUp, Keyboard, Pencil, Search } from 'lucide-react'

import { prefetchEditorFeature } from '@/lazy/features'
import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { serializeSnapshot } from '@/markdown/serializeMarkdown'
import { text } from '@/text'
import { MarkdownImportControl } from './MarkdownImportControl'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { ValidateFile } from '../types'

type EditorUtilityBarProps = {
  disabled: boolean
  interactions: BlockEditorInteractions
  model: BlockEditorModel
  readingMode?: boolean
  showModeToggle?: boolean
  showShortcutMenu?: boolean
  onFind?: () => void
  onToggleMode?: () => void
  validateFile?: ValidateFile
}

export const EditorUtilityBar = ({
  disabled,
  interactions,
  model,
  readingMode = false,
  showModeToggle = false,
  showShortcutMenu = true,
  onFind,
  onToggleMode,
  validateFile,
}: EditorUtilityBarProps) => {
  const openImageAtCaret = () => {
    model.closeSlashMenu()
    const active = document.activeElement
    const block =
      active instanceof HTMLElement
        ? active.closest<HTMLElement>('[data-block-id]')
        : null
    const candidateId =
      block?.dataset.blockId ?? model.lastFocusedBlockIdRef.current
    const blockId =
      candidateId &&
      model.blocksRef.current.some((item) => item.id === candidateId)
        ? candidateId
        : null
    void interactions.dispatchAction('insert:image', {
      scope: 'block',
      blockId,
      insertionTarget: blockId
        ? { blockId, position: 'after' }
        : undefined,
    })
  }

  const openShortcutDrawer = () => {
    model.setToolbarBlockId(null)
    model.closeInsertMenu(false)
    model.closeSlashMenu()
    interactions.dismissContextMenu()
    model.setShortcutDrawerOpen((current) => !current)
  }

  const modeLabel = readingMode
    ? text.mode.exitReading
    : text.mode.enterReading
  const modeButton =
    showModeToggle && onToggleMode ? (
      <button
        aria-label={modeLabel}
        className="block-editor__mode-toggle"
        title={modeLabel}
        type="button"
        onClick={onToggleMode}
      >
        {readingMode ? (
          <Pencil aria-hidden="true" />
        ) : (
          <BookOpen aria-hidden="true" />
        )}
      </button>
    ) : null

  const findButton = onFind && (
    <button type="button" title={text.search.find} aria-label={text.search.find}
      disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={onFind}>
      <Search aria-hidden="true" />
    </button>
  )

  if (readingMode) {
    return modeButton || findButton ? (
      <div className="block-editor__utility-bar">{findButton}{modeButton}</div>
    ) : null
  }

  return (
    <div className="block-editor__utility-bar">
      <MarkdownImportControl
        currentContent={() => model.blocksRef.current.some((block) => block.type === 'extension')
          ? JSON.stringify(model.blocksRef.current)
          : serializeSnapshot(model.blocksRef.current)}
        disabled={disabled}
        documentRevision={model.documentRevision}
        validateFile={validateFile}
        onImport={(content) => model.commit(parseMarkdownToBlocks(content))}
      />
      <button
        aria-label="上传图片"
        disabled={disabled}
        title="上传图片"
        type="button"
        onClick={openImageAtCaret}
      >
        <ImageUp aria-hidden="true" />
      </button>
      {findButton}
      {showShortcutMenu ? (
        <button
          aria-expanded={model.shortcutDrawerOpen}
          aria-label={text.shortcuts.openMenu}
          title={text.shortcuts.drawerTitle}
          type="button"
          onFocus={() => prefetchEditorFeature('floating-overlays')}
          onPointerEnter={() => prefetchEditorFeature('floating-overlays')}
          onClick={openShortcutDrawer}
        >
          <Keyboard aria-hidden="true" />
        </button>
      ) : null}
      {modeButton}
    </div>
  )
}
