import { ActiveMatch } from '../search/ActiveMatch'
import { ChevronRight } from 'lucide-react'
import {
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'

import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type { DetailsBlock as DetailsBlockType, EditorBlock } from '@/model/types'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'
import { text } from '@/text'

type DetailsBlockProps = {
  block: DetailsBlockType
  disabled: boolean
  readOnly: boolean
  readingMode?: boolean
  onChange: (
    block: DetailsBlockType,
    options?: HistoryCommitOptions,
  ) => void
  renderInnerBlock: (block: EditorBlock, index: number) => ReactNode
}

export const DetailsBlock = ({
  block,
  disabled,
  readOnly,
  readingMode = false,
  onChange,
  renderInnerBlock,
}: DetailsBlockProps) => {
  const locked = readOnly || disabled
  const [open, setExpanded] = useState(Boolean(block.open))
  const expanded = useContext(ActiveMatch)?.ancestors.includes(block.id) || open
  const composition = useCompositionTracking(block.summaryHtml, locked)
  const { ref: summaryRef, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLSpanElement>(block.summaryHtml)
  const summaryHistoryKey = `${block.id}:details-summary`
  const blockRef = useRef(block)
  blockRef.current = block

  useEffect(() => {
    setExpanded(Boolean(block.open))
  }, [block.id, block.open])

  const commitSummary = (editable: HTMLElement) => {
    if (locked) return
    const html = editable.innerHTML
    if (!composition.shouldCommit(html)) return
    onChange(
      { ...blockRef.current, summaryHtml: html },
      { historyKey: summaryHistoryKey },
    )
  }

  const handleSummaryKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.defaultPrevented) return
    if (event.key === 'Enter') {
      // 摘要只做单行标题，避免误触发外层 details 的默认切换行为。
      event.preventDefault()
    }
  }

  const innerBlocks = block.blocks
  const body =
    innerBlocks.length > 0 ? (
      <div className="block-editor__details-body">
        {innerBlocks.map((child, index) => (
          <div
            key={child.id}
            className="block-editor__details-block"
            data-details-inner-id={child.id}
          >
            {renderInnerBlock(child, index)}
          </div>
        ))}
      </div>
    ) : (
      <div className="block-editor__details-body">
        <p className="block-editor__details-empty">{text.details.emptyBody}</p>
      </div>
    )

  return (
    <details
      className="block-editor__details"
      data-block-focus-target
      data-details-block-id={block.id}
      open={expanded}
      tabIndex={-1}
    >
      <summary
        className="block-editor__details-summary"
        onClick={(event) => {
          event.preventDefault()
          if (!locked && summaryRef.current?.contains(event.target as Node)) return
          setExpanded((current) => !current)
        }}
      >
        <ChevronRight
          aria-hidden="true"
          className="block-editor__details-chevron"
        />
        <span
          ref={summaryRef}
          aria-label={text.details.summaryInputLabel}
          className="block-editor__details-summary-input"
          contentEditable={!locked}
          data-details-summary-input
          data-placeholder={
            locked || readingMode ? undefined : text.details.summaryPlaceholder
          }
          onCompositionEnd={(event) => {
            composition.endComposition()
            commitSummary(event.currentTarget)
          }}
          onCompositionStart={() => {
            if (!locked) composition.startComposition()
          }}
          onInput={(event) => {
            if (locked || composition.isComposing()) return
            if (event.nativeEvent.isComposing) return
            if (!composition.shouldCommit(event.currentTarget.innerHTML)) return
            onChange(
              {
                ...blockRef.current,
                summaryHtml: event.currentTarget.innerHTML,
              },
              isTypingInputType(event.nativeEvent.inputType)
                ? { historyKey: summaryHistoryKey }
                : undefined,
            )
          }}
          onKeyDown={handleSummaryKeyDown}
          suppressContentEditableWarning
          dangerouslySetInnerHTML={dangerouslySetInnerHTML}
        />
      </summary>
      {expanded ? body : null}
    </details>
  )
}
