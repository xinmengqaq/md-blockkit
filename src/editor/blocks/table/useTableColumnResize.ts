import { useEffect, useRef, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { setTableColumnWidth } from '@/model/commands'
import type { HistoryCommitOptions } from '@/model/history'
import type { TableBlock } from '@/model/types'

type ColumnDrag = {
  column: number
  startX: number
  startWidth: number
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
    const { column, key, startWidth, startX } = columnDrag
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
      onChange(setTableColumnWidth(block, column, nextWidth), {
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

  const beginColumnDrag = (
    column: number,
    startX: number,
    startWidth: number,
  ) => {
    dragSequenceRef.current += 1
    dragMovedRef.current = false
    currentWidthRef.current = startWidth
    setColumnDrag({
      column,
      startX,
      startWidth,
      key: `${block.id}:resize:${column}:${dragSequenceRef.current}`,
    })
  }

  const adjustColumn = (column: number, width: number) => {
    if (!disabled) onChange(setTableColumnWidth(block, column, width))
  }
  return { beginColumnDrag, adjustColumn }
}
