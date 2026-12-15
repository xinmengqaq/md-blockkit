import { memo, useRef, type KeyboardEvent } from 'react'

import type { TextBlock } from '@/model/types'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'

type QuoteBlockProps = {
  block: TextBlock
  disabled: boolean
  readOnly: boolean
  onChange: (block: TextBlock) => void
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
  const commitInput = (editable: HTMLElement) => {
    if (readOnly || disabled) return
    onChange({ ...block, html: editable.innerHTML })
  }

  return (
    <blockquote
      ref={ref}
      className="block-editor__quote block-editor__editable"
      contentEditable={!readOnly && !disabled}
      data-editor-input
      onInput={(event) => {
        if (!composingRef.current) commitInput(event.currentTarget)
      }}
      onCompositionStart={() => {
        composingRef.current = true
      }}
      onCompositionEnd={(event) => {
        composingRef.current = false
        commitInput(event.currentTarget)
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
