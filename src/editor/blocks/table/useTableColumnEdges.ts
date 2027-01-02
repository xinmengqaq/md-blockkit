import {
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'

import type { TableBlock } from '@/model/types'

export type ColumnEdge = { left: number; visible: boolean }

export const useTableColumnEdges = (
  block: TableBlock,
  scrollRef: RefObject<HTMLDivElement | null>,
  columns: number,
) => {
  const columnWidthsRef = useRef<number[]>([])
  const [columnEdges, setColumnEdges] = useState<ColumnEdge[]>([])

  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (!scroll) return
    const measureColumns = () => {
      const scrollRect = scroll.getBoundingClientRect()
      const viewportWidth = scrollRect.width
      const table = scroll.querySelector<HTMLTableElement>('table')
      const boundaries = new Map<number, { total: number; count: number }>()
      const addBoundary = (index: number, value: number) => {
        if (!Number.isFinite(value)) return
        const current = boundaries.get(index)
        if (current) {
          current.total += value
          current.count += 1
        } else {
          boundaries.set(index, { total: value, count: 1 })
        }
      }
      if (table) {
        const rows = Array.from(table.rows)
        const occupied: Array<Set<number>> = rows.map(() => new Set<number>())
        rows.forEach((row, rowIndex) => {
          let column = 0
          Array.from(row.cells).forEach((cell) => {
            while (occupied[rowIndex]?.has(column)) column += 1
            const colSpan = Math.max(1, cell.colSpan || 1)
            const rowSpan =
              cell.rowSpan === 0
                ? Math.max(1, rows.length - rowIndex)
                : Math.max(1, cell.rowSpan || 1)
            const rect = cell.getBoundingClientRect()
            const left = rect.left - scrollRect.left
            const right = rect.right - scrollRect.left
            addBoundary(column, left)
            addBoundary(column + colSpan, right)
            for (
              let occupiedRow = rowIndex;
              occupiedRow < Math.min(rows.length, rowIndex + rowSpan);
              occupiedRow += 1
            ) {
              for (
                let occupiedColumn = column;
                occupiedColumn < column + colSpan;
                occupiedColumn += 1
              ) {
                occupied[occupiedRow]?.add(occupiedColumn)
              }
            }
            column += colSpan
          })
        })
      }
      const totalColumns = columns
      const values: Array<number | null> = Array.from(
        { length: totalColumns + 1 },
        (_, index) => {
          const entry = boundaries.get(index)
          return entry ? entry.total / entry.count : null
        },
      )
      if (values[0] == null) values[0] = 0
      if (values[totalColumns] == null) {
        const tableRect = table?.getBoundingClientRect()
        values[totalColumns] = tableRect
          ? tableRect.right - scrollRect.left
          : viewportWidth || (values[0] ?? 0)
      }
      for (let index = 0; index < values.length; index += 1) {
        if (values[index] != null) continue
        let next = index + 1
        while (next < values.length && values[next] == null) next += 1
        let previous = index - 1
        while (previous >= 0 && values[previous] == null) previous -= 1
        const startValue = previous >= 0 ? (values[previous] ?? 0) : 0
        const endValue =
          next < values.length ? (values[next] ?? startValue) : startValue
        const ratio =
          next > previous ? (index - previous) / (next - previous) : 0
        values[index] = startValue + (endValue - startValue) * ratio
      }
      const edges = Array.from({ length: totalColumns }, (_, index) => {
        const left = values[index + 1] ?? values[0] ?? 0
        return {
          left,
          visible:
            viewportWidth <= 0 || (left >= -4 && left <= viewportWidth + 4),
        }
      })
      columnWidthsRef.current = Array.from(
        { length: totalColumns },
        (_, index) => {
          const start = values[index] ?? 0
          const end = values[index + 1] ?? start
          return Math.max(0, end - start)
        },
      )
      setColumnEdges((previous) => {
        if (
          previous.length === edges.length &&
          previous.every(
            (edge, index) =>
              edge.left === edges[index].left &&
              edge.visible === edges[index].visible,
          )
        ) {
          return previous
        }
        return edges
      })
    }
    measureColumns()
    scroll.addEventListener('scroll', measureColumns, { passive: true })
    window.addEventListener('resize', measureColumns)
    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measureColumns)
      observer.observe(scroll)
      const table = scroll.querySelector('table')
      if (table) observer.observe(table)
    }
    return () => {
      scroll.removeEventListener('scroll', measureColumns)
      window.removeEventListener('resize', measureColumns)
      observer?.disconnect()
    }
  }, [block, columns, scrollRef])

  return { columnEdges, columnWidthsRef }
}
