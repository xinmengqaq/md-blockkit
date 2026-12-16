import { ImageUp, Keyboard } from 'lucide-react'

import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { serializeBlocksToMarkdown } from '@/markdown/serializeMarkdown'
import { MarkdownImportControl } from './MarkdownImportControl'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import type { ValidateFile } from '../types'

type EditorUtilityBarProps = {
  disabled: boolean
  imageUpload: EditorImageUpload
  interactions: BlockEditorInteractions
  model: BlockEditorModel
  validateFile?: ValidateFile
}

export const EditorUtilityBar = ({
  disabled,
  imageUpload,
  interactions,
  model,
  validateFile,
}: EditorUtilityBarProps) => {
  const openImageAtCaret = () => {
    const active = document.activeElement
    const block =
      active instanceof HTMLElement
        ? active.closest<HTMLElement>('[data-block-id]')
        : null
    const blockId =
      block?.dataset.blockId ?? model.lastFocusedBlockIdRef.current
    imageUpload.openInsert(
      blockId ? { blockId, position: 'after' } : undefined,
    )
  }

  const openShortcutDrawer = () => {
    model.setToolbarBlockId(null)
    model.closeInsertMenu(false)
    interactions.dismissTextToolbar()
    model.setShortcutDrawerOpen((current) => !current)
  }

  return (
    <div className="block-editor__utility-bar">
      <MarkdownImportControl
        currentContent={serializeBlocksToMarkdown(model.blocks)}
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
      <button
        aria-expanded={model.shortcutDrawerOpen}
        aria-label="打开快捷键概览"
        title="快捷键概览"
        type="button"
        onClick={openShortcutDrawer}
      >
        <Keyboard aria-hidden="true" />
      </button>
    </div>
  )
}
