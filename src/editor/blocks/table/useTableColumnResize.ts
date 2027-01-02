import { useEffect, useRef, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import {
  getTableDimensions,
  setTableColumnWidths,
} from '@/model/commands/table'
import type { HistoryCommitOptions } from '@/model/history'
import type { TableBlock } from '@/model/types'

type ColumnDrag = {
  column: number
  startX: number
  startWidth: number
  baseWidths: number[]
  key: string
}

export const useTableColumnResize = (
  block: TableBlock,
  onChange: (block: TableBlock, options?: HistoryCommitOptions) => void,
  disabled = false,
  onRevertHistoryGroup?: (key: string) => void,
) => {
  const [columnDrag, setColumnDrag] = useState<ColumnDrag | null>(null)
  const dragSequenceRef = useRef(0)
  const dragMovedRef = useRef(false)
  const currentWidthRef = useRef(0)

  useEffect(() => {
    if (disabled) setColumnDrag(null)
  }, [disabled])

  useEffect(() => {
    if (disabled || !columnDrag) return
    const { column, key, startWidth, startX, baseWidths } = columnDrag
    const onMouseMove = (event: globalThis.MouseEvent) => {
      const nextWidth = startWidth + event.clientX - startX
      if (nextWidth === currentWidthRef.current) return
      currentWidthRef.current = nextWidth
      if (nextWidth === startWidth && dragMovedRef.current) {
        dragMovedRef.current = false
        onRevertHistoryGroup?.(key)
        return
      }
      dragMovedRef.current = true
      const draggedWidth = Math.max(64, Math.min(640, Math.round(nextWidth)))
      const widths = baseWidths.map((width, index) =>
        index === column ? draggedWidth : width,
      )
      onChange(setTableColumnWidths(block, widths), {
        historyKey: key,
        mergeWindowMs: Infinity,
      })
    }
    const onMouseUp = () => setColumnDrag(null)
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || isComposingKeyboardEvent(event)) return
      event.preventDefault()
      if (dragMovedRef.current) onRevertHistoryGroup?.(key)
      dragMovedRef.current = false
      setColumnDrag(null)
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [block, columnDrag, disabled, onChange, onRevertHistoryGroup])

  const resolveBaseWidths = (columnWidths: number[]) => {
    const columns = getTableDimensions(block).columns
    return Array.from({ length: columns }, (_, index) => {
      const measured = Math.round(columnWidths[index] ?? 0)
      if (measured > 0) return measured
      const stored = Number.parseInt(block.columnWidths[index] ?? '', 10)
      return stored > 0 ? stored : 160
    })
  }

  const beginColumnDrag = (
    column: number,
    startX: number,
    startWidth: number,
    columnWidths: number[],
  ) => {
    dragSequenceRef.current += 1
    dragMovedRef.current = false
    currentWidthRef.current = startWidth
    setColumnDrag({
      column,
      startX,
      startWidth,
      baseWidths: resolveBaseWidths(columnWidths),
      key: `${block.id}:resize:${column}:${dragSequenceRef.current}`,
    })
  }

  const adjustColumn = (
    column: number,
    width: number,
    columnWidths: number[],
  ) => {
    if (disabled) return
    const widths = resolveBaseWidths(columnWidths)
    widths[column] = Math.max(64, Math.min(640, Math.round(width)))
    onChange(setTableColumnWidths(block, widths))
  }
  return { beginColumnDrag, adjustColumn }
}
