import { memo, useRef, type KeyboardEvent } from 'react'

import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type { TextBlock } from '@/model/types'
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
  const composingRef = useRef(false)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLParagraphElement>(block.html)
  const historyKey = `${block.id}:text`
  const commitInput = (
    editable: HTMLElement,
    options: { skipShortcut?: boolean; historyKey?: string } = {},
  ) => {
    if (readOnly || disabled) return
    if (!options.skipShortcut && onTextChange(editable.textContent ?? '')) {
      return
    }
    onChange(
      { ...block, html: editable.innerHTML },
      options.historyKey ? { historyKey: options.historyKey } : undefined,
    )
  }

  return (
    <p
      ref={ref}
      className="block-editor__paragraph block-editor__editable"
      contentEditable={!readOnly && !disabled}
      data-editor-input
      data-placeholder={placeholder}
      onInput={(event) => {
        if (composingRef.current) return
        const inputType = event.nativeEvent.inputType
        commitInput(event.currentTarget, {
          skipShortcut: inputType === 'insertFromPaste',
          historyKey: isTypingInputType(inputType) ? historyKey : undefined,
        })
      }}
      onCompositionStart={() => {
        composingRef.current = true
      }}
      onCompositionEnd={(event) => {
        composingRef.current = false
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
