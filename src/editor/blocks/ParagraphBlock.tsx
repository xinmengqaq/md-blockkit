import { memo, type KeyboardEvent, type Ref } from 'react'

import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type { TextBlock } from '@/model/types'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'

type ParagraphBlockProps = {
  block: TextBlock
  disabled: boolean
  readOnly: boolean
  placeholder?: string
  onChange: (block: TextBlock, options?: HistoryCommitOptions) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onTextChange: (text: string) => boolean
}

const ParagraphBlockComponent = ({
  block,
  disabled,
  readOnly,
  placeholder,
  onChange,
  onKeyDown,
  onTextChange,
}: ParagraphBlockProps) => {
  const composition = useCompositionTracking(block.html, readOnly || disabled)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLElement>(block.html)
  const historyKey = `${block.id}:text`
  const hasBlockContainer = /^\s*<div\b/i.test(block.html)
  const Tag = hasBlockContainer ? 'div' : 'p'
  const commitInput = (
    editable: HTMLElement,
    options: { skipShortcut?: boolean; historyKey?: string } = {},
  ) => {
    if (readOnly || disabled) return
    const html = editable.innerHTML
    if (!composition.shouldCommit(html)) return
    if (!options.skipShortcut && onTextChange(editable.textContent ?? '')) {
      return
    }
    onChange(
      { ...block, html },
      options.historyKey ? { historyKey: options.historyKey } : undefined,
    )
  }

  return (
    <Tag
      ref={
        ref as Ref<HTMLParagraphElement> & Ref<HTMLDivElement>
      }
      className="block-editor__paragraph block-editor__editable"
      contentEditable={!readOnly && !disabled}
      data-editor-input
      data-placeholder={placeholder}
      onInput={(event) => {
        if (composition.isComposing() || event.nativeEvent.isComposing) {
          return
        }
        const inputType = event.nativeEvent.inputType
        commitInput(event.currentTarget, {
          skipShortcut: inputType === 'insertFromPaste',
          historyKey: isTypingInputType(inputType) ? historyKey : undefined,
        })
      }}
      onCompositionStart={() => {
        composition.startComposition()
      }}
      onCompositionEnd={(event) => {
        composition.endComposition()
        commitInput(event.currentTarget, { historyKey })
      }}
      onKeyDown={onKeyDown}
      suppressContentEditableWarning
      dangerouslySetInnerHTML={dangerouslySetInnerHTML}
    />
  )
}

export const ParagraphBlock = memo(
  ParagraphBlockComponent,
  (previous, next) =>
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly &&
    previous.placeholder === next.placeholder,
)
