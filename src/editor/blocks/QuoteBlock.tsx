import { memo, type KeyboardEvent } from 'react'

import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type { TextBlock } from '@/model/types'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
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
  const composition = useCompositionTracking(block.html, readOnly || disabled)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLQuoteElement>(block.html)
  const historyKey = `${block.id}:text`
  const commitInput = (
    editable: HTMLElement,
    options?: HistoryCommitOptions,
  ) => {
    if (readOnly || disabled) return
    const html = editable.innerHTML
    if (!composition.shouldCommit(html)) return
    onChange({ ...block, html }, options?.historyKey ? options : undefined)
  }

  return (
    <blockquote
      ref={ref}
      className="block-editor__quote block-editor__editable"
      contentEditable={!readOnly && !disabled}
      data-editor-input
      onInput={(event) => {
        if (composition.isComposing() || event.nativeEvent.isComposing) {
          return
        }
        commitInput(
          event.currentTarget,
          isTypingInputType(event.nativeEvent.inputType)
            ? { historyKey }
            : undefined,
        )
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

export const QuoteBlock = memo(
  QuoteBlockComponent,
  (previous, next) =>
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly,
)
