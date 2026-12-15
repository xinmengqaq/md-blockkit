import { memo, useRef, type KeyboardEvent } from 'react'

import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type { TextBlock } from '@/model/types'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'

type QuoteBlockProps = {
  block: TextBlock
  disabled: boolean
  readOnly: boolean
  onChange: (block: TextBlock, options?: HistoryCommitOptions) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

const QuoteBlockComponent = ({
  block,
  disabled,
  readOnly,
  onChange,
  onKeyDown,
}: QuoteBlockProps) => {
  const composingRef = useRef(false)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLQuoteElement>(block.html)
  const historyKey = `${block.id}:text`
  const commitInput = (
    editable: HTMLElement,
    options?: HistoryCommitOptions,
  ) => {
    if (readOnly || disabled) return
    onChange(
      { ...block, html: editable.innerHTML },
      options?.historyKey ? options : undefined,
    )
  }

  return (
    <blockquote
      ref={ref}
      className="block-editor__quote block-editor__editable"
      contentEditable={!readOnly && !disabled}
      data-editor-input
      onInput={(event) => {
        if (composingRef.current) return
        commitInput(
          event.currentTarget,
          isTypingInputType(event.nativeEvent.inputType)
            ? { historyKey }
            : undefined,
        )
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

export const QuoteBlock = memo(
  QuoteBlockComponent,
  (previous, next) =>
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly,
)
