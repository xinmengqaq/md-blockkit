import {
  useLayoutEffect,
  useState,
  type RefObject,
} from 'react'

import type { TableCellArea } from '@/model/commands'
import type { TableBlock } from '@/model/types'

export type EdgePositions = {
  cellId: string
  row: { left: number; top: number }
  column: { left: number; top: number }
}

const clampPosition = (value: number, min: number, max: number) =>
  max > min ? Math.min(Math.max(value, min), max) : value

type UseTableCellEdgePositionsOptions = {
  block: TableBlock
  currentArea: TableCellArea | undefined
  currentCellId: string | null
  locked: boolean
  wrapRef: RefObject<HTMLDivElement | null>
  scrollRef: RefObject<HTMLDivElement | null>
}

export const useTableCellEdgePositions = ({
  block,
  currentArea,
  currentCellId,
  locked,
  wrapRef,
  scrollRef,
}: UseTableCellEdgePositionsOptions) => {
  const [edgePositions, setEdgePositions] = useState<EdgePositions | null>(
    null,
  )

  useLayoutEffect(() => {
    if (locked || !currentArea || !currentCellId) {
      setEdgePositions(null)
      return
    }
    const wrap = wrapRef.current
    const scroll = scrollRef.current
    if (!wrap || !scroll) {
      setEdgePositions(null)
      return
    }
    const measure = () => {
      const cellElement = Array.from(
        scroll.querySelectorAll<HTMLElement>('[data-table-cell-id]'),
      ).find((element) => element.dataset.tableCellId === currentCellId)
      if (!cellElement) {
        setEdgePositions(null)
        return
      }
      const wrapRect = wrap.getBoundingClientRect()
      const scrollRect = scroll.getBoundingClientRect()
      const cellRect = cellElement.getBoundingClientRect()
      const scrollLeft = scrollRect.left - wrapRect.left
      const scrollTop = scrollRect.top - wrapRect.top
      const scrollRight = scrollRect.right - wrapRect.left
      const scrollBottom = scrollRect.bottom - wrapRect.top
      const columnLeft = clampPosition(
        cellRect.right - wrapRect.left,
        scrollLeft + 8,
        scrollRight - 8,
      )
      const rowTop = clampPosition(
        cellRect.bottom - wrapRect.top,
        scrollTop + 8,
        scrollBottom - 8,
      )
      setEdgePositions({
        cellId: currentCellId,
        row: { left: scrollLeft, top: rowTop },
        column: { left: columnLeft, top: scrollTop },
      })
    }
    measure()
    scroll.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      scroll.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [block, currentArea, currentCellId, locked, scrollRef, wrapRef])

  return { edgePositions, setEdgePositions }
}
