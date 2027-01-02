import type { TableBlock } from '@/model/types'
import { text } from '@/text'

import type { ColumnEdge } from './useTableColumnEdges'

type TableResizeHandlesProps = {
  block: TableBlock
  locked: boolean
  disabled: boolean
  columns: number
  columnEdges: ColumnEdge[]
  columnWidthsRef: { current: number[] }
  adjustColumn: (
    columnIndex: number,
    width: number,
    columnWidths: number[],
  ) => void
  beginColumnDrag: (
    columnIndex: number,
    clientX: number,
    width: number,
    columnWidths: number[],
  ) => void
}

export const TableResizeHandles = ({
  block,
  locked,
  disabled,
  columns,
  columnEdges,
  columnWidthsRef,
  adjustColumn,
  beginColumnDrag,
}: TableResizeHandlesProps) => {
  return (
    <div className="block-editor__table-resize-controls">
      {Array.from({ length: columns }, (_, index) => {
        const edge = columnEdges[index]
        const measuredWidth = columnWidthsRef.current[index] ?? 0
        const width =
          Math.round(measuredWidth) ||
          Number.parseInt(block.columnWidths[index] ?? '', 10) ||
          160
        return (
          <div
            key={index}
            aria-disabled={disabled || undefined}
            aria-label={text.table.resizeColumn(index + 1)}
            aria-valuenow={width}
            aria-valuemin={64}
            aria-valuemax={640}
            onKeyDown={(event) => {
              if (
                locked ||
                !['ArrowLeft', 'ArrowRight'].includes(event.key)
              )
                return
              event.preventDefault()
              event.stopPropagation()
              adjustColumn(
                index,
                width + (event.key === 'ArrowLeft' ? -10 : 10),
                columnWidthsRef.current,
              )
            }}
            aria-orientation="vertical"
            className="block-editor__table-resize-handle"
            role="separator"
            style={{
              left:
                edge && Number.isFinite(edge.left)
                  ? `${edge.left}px`
                  : `${((index + 1) / columns) * 100}%`,
              visibility: edge && !edge.visible ? 'hidden' : undefined,
              pointerEvents: edge && !edge.visible ? 'none' : undefined,
            }}
            tabIndex={disabled ? -1 : 0}
            onMouseDown={(event) => {
              if (locked) return
              event.preventDefault()
              beginColumnDrag(
                index,
                event.clientX,
                width,
                columnWidthsRef.current,
              )
            }}
          />
        )
      })}
    </div>
  )
}
