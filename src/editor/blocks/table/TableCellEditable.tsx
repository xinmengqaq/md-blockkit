import {
  type KeyboardEvent,
  type MutableRefObject,
} from 'react'

import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'

export type TableCellEditableProps = {
  cellId: string
  html: string
  disabled: boolean
  readOnly: boolean
  historyKey: string
  composingCellRef: MutableRefObject<string | null>
  onCommit: (
    cellId: string,
    editable: HTMLElement,
    options?: HistoryCommitOptions,
  ) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

export const TableCellEditable = ({
  cellId,
  html,
  disabled,
  readOnly,
  historyKey,
  composingCellRef,
  onCommit,
  onKeyDown,
}: TableCellEditableProps) => {
  const locked = readOnly || disabled
  const composition = useCompositionTracking(html, locked)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLSpanElement>(html)

  return (
    <span
      ref={ref}
      className="block-editor__editable"
      contentEditable={!locked}
      data-editor-input
      data-table-cell-input
      onInput={(event) => {
        if (
          locked ||
          composition.isComposing() ||
          event.nativeEvent.isComposing
        ) {
          return
        }
        if (composingCellRef.current !== cellId) {
          const inputType = event.nativeEvent.inputType
          if (!composition.shouldCommit(event.currentTarget.innerHTML)) return
          onCommit(
            cellId,
            event.currentTarget,
            isTypingInputType(inputType) ? { historyKey } : undefined,
          )
        }
      }}
      onCompositionStart={() => {
        composition.startComposition()
        composingCellRef.current = cellId
      }}
      onCompositionEnd={(event) => {
        composition.endComposition()
        composingCellRef.current = null
        if (locked) return
        if (!composition.shouldCommit(event.currentTarget.innerHTML)) return
        onCommit(cellId, event.currentTarget, { historyKey })
      }}
      onKeyDown={onKeyDown}
      suppressContentEditableWarning
      dangerouslySetInnerHTML={dangerouslySetInnerHTML}
    />
  )
}
