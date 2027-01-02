import { memo, type KeyboardEvent } from 'react'

import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type { HeadingBlock as HeadingBlockType } from '@/model/types'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'

type HeadingBlockProps = {
  block: HeadingBlockType
  disabled: boolean
  readOnly: boolean
  onChange: (block: HeadingBlockType, options?: HistoryCommitOptions) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

const HeadingBlockComponent = ({
  block,
  disabled,
  readOnly,
  onChange,
  onKeyDown,
}: HeadingBlockProps) => {
  const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
  const composition = useCompositionTracking(block.html, readOnly || disabled)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLHeadingElement>(block.html)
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
    <Tag
      ref={ref}
      className={`block-editor__heading block-editor__heading--${block.level} block-editor__editable`}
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

export const HeadingBlock = memo(
  HeadingBlockComponent,
  (previous, next) =>
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly,
)
