import { memo, useRef, type KeyboardEvent } from 'react'

import type { HeadingBlock as HeadingBlockType } from '@/model/types'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'

type HeadingBlockProps = {
  block: HeadingBlockType
  disabled: boolean
  readOnly: boolean
  onChange: (block: HeadingBlockType) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

const HeadingBlockComponent = ({
  block,
  disabled,
  readOnly,
  onChange,
  onKeyDown,
}: HeadingBlockProps) => {
  const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4'
  const composingRef = useRef(false)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLHeadingElement>(block.html)
  const commitInput = (editable: HTMLElement) => {
    if (readOnly || disabled) return
    onChange({ ...block, html: editable.innerHTML })
  }

  return (
    <Tag
      ref={ref}
      className={`block-editor__heading block-editor__heading--${block.level} block-editor__editable`}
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

export const HeadingBlock = memo(
  HeadingBlockComponent,
  (previous, next) =>
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly,
)
