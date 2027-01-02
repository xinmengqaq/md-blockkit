import { Plus } from 'lucide-react'

import type { TableCellArea } from '@/model/commands'
import { insertTableColumn, insertTableRow } from '@/model/commands'
import type { TableBlock } from '@/model/types'
import { text } from '@/text'

import type { EdgePositions } from './useTableCellEdgePositions'

type TableEdgeControlsProps = {
  block: TableBlock
  locked: boolean
  disabled: boolean
  currentArea: TableCellArea | undefined
  currentCellId: string | null
  edgePositions: EdgePositions | null
  onChange: (block: TableBlock) => void
}

export const TableEdgeControls = ({
  block,
  locked,
  disabled,
  currentArea,
  currentCellId,
  edgePositions,
  onChange,
}: TableEdgeControlsProps) => {
  if (
    locked ||
    !currentArea ||
    !currentCellId ||
    edgePositions?.cellId !== currentCellId
  ) {
    return null
  }
  return (
    <div className="block-editor__table-edge-controls">
      <button
        aria-label={text.table.insertRowAfter(
          currentArea.row + currentArea.cell.rowspan,
        )}
        className="block-editor__table-edge-button block-editor__table-edge-button--row"
        data-table-edge="row"
        disabled={disabled}
        style={{
          left: edgePositions.row.left,
          top: edgePositions.row.top,
        }}
        title={text.table.insertRowTitle}
        type="button"
        onClick={() => {
          if (locked) return
          onChange(
            insertTableRow(
              block,
              currentArea.row + currentArea.cell.rowspan - 1,
              'after',
            ),
          )
        }}
      >
        <Plus aria-hidden="true" />
      </button>
      <button
        aria-label={text.table.insertColumnAfter(
          currentArea.column + currentArea.cell.colspan,
        )}
        className="block-editor__table-edge-button block-editor__table-edge-button--column"
        data-table-edge="column"
        disabled={disabled}
        style={{
          left: edgePositions.column.left,
          top: edgePositions.column.top,
        }}
        title={text.table.insertColumnTitle}
        type="button"
        onClick={() => {
          if (locked) return
          onChange(
            insertTableColumn(
              block,
              currentArea.column + currentArea.cell.colspan - 1,
              'after',
            ),
          )
        }}
      >
        <Plus aria-hidden="true" />
      </button>
    </div>
  )
}
