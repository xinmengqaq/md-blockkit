import {
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Plus } from 'lucide-react'

import {
  getTableCellAreas,
  getTableDimensions,
  insertTableColumn,
  insertTableRow,
  setTableCellsAlignment,
} from '@/model/commands'
import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type {
  TableBlock as TableBlockType,
  TableCell,
  TextAlign,
} from '@/model/types'
import { isComposingKeyboardEvent } from '@/composition'
import {
  isPointInsideCellSelection,
  isPointInsideTextSelection,
} from '@/editor/selection/contextMenuHit'
import {
  getEditorSelection,
  hasSelectedTextIn,
} from '@/editor/selection/selectionRange'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'
import type { EditorKeymap } from '@/editor/keymap/resolve'
import { text } from '@/text'
import { TableToolbar } from './TableToolbar'
import { useTableColumnResize } from './useTableColumnResize'
import { useTableMenu } from './useTableMenu'
import { useTableSelection } from './useTableSelection'

type TableBlockProps = {
  block: TableBlockType
  disabled: boolean
  readOnly: boolean
  keymap: EditorKeymap
  onChange: (block: TableBlockType, options?: HistoryCommitOptions) => void
  onDelete: () => void
  onRevertHistoryGroup?: (key: string) => void
  onDismissContextMenu?: () => void
  isContextMenuOpen?: () => boolean
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

const tableMenuInteractiveSelector =
  '.block-editor__table-menu, .block-editor__context-menu'

const FORMAT_SHORTCUT_IDS = [
  'format:bold',
  'format:italic',
  'format:underline',
  'format:strikethrough',
  'format:link',
] as const

const isCellTextTarget = (target: EventTarget | null) => {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null
  return Boolean(element?.closest('[data-table-cell-input]'))
}

type TableCellEditableProps = {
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

const TableCellEditable = ({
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

type EdgePositions = {
  cellId: string
  row: { left: number; top: number }
  column: { left: number; top: number }
}

const clampPosition = (value: number, min: number, max: number) =>
  max > min ? Math.min(Math.max(value, min), max) : value

const TableBlockComponent = ({
  block,
  disabled,
  readOnly,
  keymap,
  onChange,
  onDelete,
  onRevertHistoryGroup,
  onDismissContextMenu,
  isContextMenuOpen,
  onKeyDown,
}: TableBlockProps) => {
  const wrapRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const composingCellRef = useRef<string | null>(null)
  const columnWidthsRef = useRef<number[]>([])
  const pointerDownInsideRef = useRef(false)
  const [columnEdges, setColumnEdges] = useState<
    Array<{ left: number; visible: boolean }>
  >([])
  const locked = readOnly || disabled
  const selection = useTableSelection(block)
  const { beginColumnDrag, adjustColumn } = useTableColumnResize(
    block,
    onChange,
    locked,
    onRevertHistoryGroup,
  )
  const areas = useMemo(() => getTableCellAreas(block), [block])
  const dimensions = useMemo(() => getTableDimensions(block), [block])
  const allColumnsExplicit = useMemo(
    () =>
      Array.from({ length: dimensions.columns }, (_, index) =>
        Boolean(block.columnWidths[index]?.trim()),
      ).every(Boolean),
    [block.columnWidths, dimensions.columns],
  )
  const activeArea =
    areas.find((area) => area.cell.id === selection.activeId) ?? areas[0]
  const activeCell = activeArea?.cell
  const menu = useTableMenu({
    block,
    activeRow: activeArea?.row,
    activeColumn: activeArea?.column,
    activeCellId: activeArea?.cell.id,
    selectedIds: selection.selectedIds,
    setSelectedIds: selection.setSelectedIds,
    setActiveId: selection.setActiveId,
    disabled: locked,
    onChange,
    onDelete,
  })
  const { clearRange, clearSelection, setActiveId } = selection
  const { closeMenu } = menu
  const [currentCellId, setCurrentCellId] = useState<string | null>(null)
  const [edgePositions, setEdgePositions] = useState<EdgePositions | null>(
    null,
  )
  const currentArea = currentCellId
    ? areas.find((area) => area.cell.id === currentCellId)
    : undefined

  useEffect(() => {
    if (!locked) return
    clearSelection()
    closeMenu()
    setCurrentCellId(null)
    setEdgePositions(null)
  }, [clearSelection, closeMenu, locked])

  useEffect(() => {
    if (currentCellId && !currentArea) {
      setCurrentCellId(null)
      setEdgePositions(null)
    }
  }, [currentArea, currentCellId])

  useEffect(() => {
    const resetPointerDown = () => {
      pointerDownInsideRef.current = false
    }
    document.addEventListener('pointerup', resetPointerDown, true)
    document.addEventListener('pointercancel', resetPointerDown, true)
    return () => {
      document.removeEventListener('pointerup', resetPointerDown, true)
      document.removeEventListener('pointercancel', resetPointerDown, true)
    }
  }, [])

  // 点击表格及其菜单之外时，清理残留的单元格范围选区。
  useEffect(() => {
    if (locked || !selection.selectedIds.length) return
    const handleOutsidePointerDown = (event: Event) => {
      const wrap = wrapRef.current
      if (wrap && event.target instanceof Node && wrap.contains(event.target))
        return
      if (
        event.target instanceof Element &&
        event.target.closest(tableMenuInteractiveSelector)
      ) {
        return
      }
      clearRange()
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown, true)
    document.addEventListener('mousedown', handleOutsidePointerDown, true)
    document.addEventListener('click', handleOutsidePointerDown, true)
    return () => {
      document.removeEventListener(
        'pointerdown',
        handleOutsidePointerDown,
        true,
      )
      document.removeEventListener('mousedown', handleOutsidePointerDown, true)
      document.removeEventListener('click', handleOutsidePointerDown, true)
    }
  }, [clearRange, locked, selection.selectedIds.length])

  useEffect(() => {
    if (locked || !selection.selectedIds.length) return
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        isComposingKeyboardEvent(event) ||
        menu.menuOpen ||
        isContextMenuOpen?.()
      ) {
        return
      }
      clearRange()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [
    clearRange,
    isContextMenuOpen,
    locked,
    menu.menuOpen,
    selection.selectedIds.length,
  ])

  useEffect(() => {
    if (locked) return
    const handleSelectionChange = () => {
      const wrap = wrapRef.current
      if (!wrap) return
      const editor = wrap.closest<HTMLElement>('.block-editor')
      const textSelection = getEditorSelection(editor ?? null)
      if (
        !textSelection ||
        textSelection.range.collapsed ||
        !wrap.contains(textSelection.editable)
      ) {
        return
      }
      const cellElement = textSelection.editable.closest<HTMLElement>(
        '[data-table-cell-id]',
      )
      const cellId = cellElement?.dataset.tableCellId
      if (!cellId) return
      // 文字选区与单元格范围选区可以同时存在，只更新当前单元格。
      setActiveId(cellId)
    }
    document.addEventListener('selectionchange', handleSelectionChange)
    return () =>
      document.removeEventListener('selectionchange', handleSelectionChange)
  }, [locked, setActiveId])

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
      const totalColumns = dimensions.columns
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
        const ratio = next > previous ? (index - previous) / (next - previous) : 0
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
  }, [block, dimensions.columns])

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
  }, [block, currentArea, currentCellId, locked])

  const commitCell = (
    cellId: string,
    editable: HTMLElement,
    options?: HistoryCommitOptions,
  ) => {
    if (locked) return
    onChange(
      {
        ...block,
        rows: block.rows.map((currentRow) =>
          currentRow.map((currentCell: TableCell) =>
            currentCell.id === cellId
              ? { ...currentCell, html: editable.innerHTML }
              : currentCell,
          ),
        ),
      },
      options?.historyKey ? options : undefined,
    )
  }

  const handleCellKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (locked) return
    if (event.defaultPrevented) return
    if (event.nativeEvent.isComposing) {
      onKeyDown(event)
      return
    }
    const hasSelection = hasSelectedTextIn(event.currentTarget)
    const explicitRowBefore =
      Boolean(activeArea) &&
      keymap.matchesExplicit('table:insert-row-before', event)
    const explicitRowAfter =
      Boolean(activeArea) &&
      keymap.matchesExplicit('table:insert-row-after', event)
    const explicitMove = keymap.matchesExplicit('table:move-cell', event)
    const explicitLineBreak = keymap.matchesExplicit(
      'block:line-break',
      event,
    )
    const explicitFormat =
      hasSelection &&
      FORMAT_SHORTCUT_IDS.some((id) => keymap.matchesExplicit(id, event))
    if (
      explicitRowBefore ||
      explicitRowAfter ||
      explicitMove ||
      explicitFormat ||
      explicitLineBreak
    ) {
      if (activeArea && explicitRowBefore) {
        event.preventDefault()
        onChange(insertTableRow(block, activeArea.row, 'before'))
        return
      }
      if (activeArea && explicitRowAfter) {
        event.preventDefault()
        onChange(insertTableRow(block, activeArea.row, 'after'))
        return
      }
      if (explicitMove) {
        const moveIndex = keymap.matchIndex('table:move-cell', event)
        if (moveIndex >= 0) {
          const inputs = Array.from(
            wrapRef.current?.querySelectorAll<HTMLElement>(
              '[data-table-cell-input]',
            ) ?? [],
          )
          const index = inputs.indexOf(event.currentTarget)
          const nextIndex = index + (moveIndex === 0 ? 1 : -1)
          if (inputs[nextIndex]) {
            event.preventDefault()
            if (selection.selectedIds.length) clearRange()
            inputs[nextIndex].focus()
            return
          }
        }
      }
      onKeyDown(event)
      return
    }
    if (activeArea) {
      if (keymap.matches('table:insert-row-before', event)) {
        event.preventDefault()
        onChange(insertTableRow(block, activeArea.row, 'before'))
        return
      }
      if (keymap.matches('table:insert-row-after', event)) {
        event.preventDefault()
        onChange(insertTableRow(block, activeArea.row, 'after'))
        return
      }
    }
    const moveIndex = keymap.matchIndex('table:move-cell', event)
    if (moveIndex >= 0) {
      const inputs = Array.from(
        wrapRef.current?.querySelectorAll<HTMLElement>(
          '[data-table-cell-input]',
        ) ?? [],
      )
      const index = inputs.indexOf(event.currentTarget)
      const nextIndex = index + (moveIndex === 0 ? 1 : -1)
      if (inputs[nextIndex]) {
        event.preventDefault()
        if (selection.selectedIds.length) clearRange()
        inputs[nextIndex].focus()
      }
    }
    onKeyDown(event)
  }

  const findCellElement = (targetCellId: string) =>
    Array.from(
      wrapRef.current?.querySelectorAll<HTMLElement>('[data-table-cell-id]') ??
        [],
    ).find((element) => element.dataset.tableCellId === targetCellId) ?? null

  const handleCellContextMenu = (
    event: ReactMouseEvent<HTMLTableCellElement>,
    cellId: string,
  ) => {
    if (locked) return
    const wrap = wrapRef.current
    const editor = wrap?.closest<HTMLElement>('.block-editor') ?? null
    const textSelection = getEditorSelection(editor)
    if (
      !selection.selectedIds.length &&
      wrap &&
      textSelection &&
      wrap.contains(textSelection.editable) &&
      isPointInsideTextSelection(
        textSelection,
        event.clientX,
        event.clientY,
        event.target as Element,
      )
    ) {
      // 只有文字选区（没有单元格选中态）时，命中文字选区（含安全边距）
      // 才交给全局右键菜单打开文字菜单，并把当前单元格设为选中态。
      selection.prepareContextMenu(cellId)
      closeMenu()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    // 清掉旧文字选区和全局菜单，避免两个菜单同时存在。
    onDismissContextMenu?.()
    const targetInSelected = selection.selectedIds.includes(cellId)
    const hitsCellSelection =
      targetInSelected ||
      isPointInsideCellSelection(
        selection.selectedIds,
        findCellElement,
        event.clientX,
        event.clientY,
      )
    if (hitsCellSelection) {
      if (targetInSelected) selection.prepareContextMenu(cellId)
    } else {
      selection.prepareContextMenu(cellId)
    }
    menu.openMenu(event.clientX, event.clientY)
  }

  const handleWrapBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    if (pointerDownInsideRef.current) return
    const wrap = wrapRef.current
    const next = event.relatedTarget
    if (wrap && next instanceof Node && wrap.contains(next)) return
    if (next instanceof Element && next.closest(tableMenuInteractiveSelector)) {
      return
    }
    setCurrentCellId(null)
    setEdgePositions(null)
    if (menu.menuOpen || isContextMenuOpen?.()) return
    if (selection.selectedIds.length) clearRange()
  }

  const actionCellIds = selection.selectedIds.length
    ? selection.selectedIds
    : activeCell
      ? [activeCell.id]
      : []

  return (
    <div
      ref={wrapRef}
      className="block-editor__table-wrap"
      onBlur={handleWrapBlur}
      onPointerDownCapture={() => {
        pointerDownInsideRef.current = true
      }}
      onMouseLeave={() => {
        setCurrentCellId(null)
        setEdgePositions(null)
      }}
    >
      <div ref={scrollRef} className="block-editor__table-scroll">
        <table
          className={
            allColumnsExplicit
              ? 'block-editor__table block-editor__table--fixed'
              : 'block-editor__table'
          }
        >
          {allColumnsExplicit ? (
            <colgroup>
              {Array.from({ length: dimensions.columns }, (_, index) => {
                const width = block.columnWidths[index]
                return <col key={index} style={width ? { width } : undefined} />
              })}
            </colgroup>
          ) : null}
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell) => {
                  const Cell = block.hasHeader && rowIndex === 0 ? 'th' : 'td'
                  return (
                    <Cell
                      key={cell.id}
                      className={
                        selection.selectedIds.includes(cell.id)
                          ? 'is-selected'
                          : undefined
                      }
                      colSpan={cell.colspan}
                      data-table-cell-id={cell.id}
                      rowSpan={cell.rowspan}
                      style={{ textAlign: cell.align }}
                      onClick={(event) => {
                        if (locked) return
                        if (event.detail >= 2) {
                          event.preventDefault()
                          window.getSelection()?.removeAllRanges()
                          selection.selectCell(cell.id)
                          return
                        }
                        if (event.shiftKey) {
                          event.preventDefault()
                          window.getSelection()?.removeAllRanges()
                          selection.selectCellRange(cell.id)
                          return
                        }
                        if (!isCellTextTarget(event.target)) {
                          event.preventDefault()
                          window.getSelection()?.removeAllRanges()
                          selection.selectCell(cell.id)
                          return
                        }
                        selection.focusCell(cell.id)
                      }}
                      onDoubleClick={(event) => {
                        if (locked) return
                        event.preventDefault()
                        window.getSelection()?.removeAllRanges()
                        selection.selectCell(cell.id)
                      }}
                      onContextMenu={(event) =>
                        handleCellContextMenu(event, cell.id)
                      }
                      onFocus={() => {
                        if (locked) return
                        setCurrentCellId(cell.id)
                        setActiveId(cell.id)
                      }}
                      onMouseDown={(event) => {
                        if (locked || event.button !== 0) return
                        if (event.detail >= 2) {
                          event.preventDefault()
                          window.getSelection()?.removeAllRanges()
                          return
                        }
                        if (!event.shiftKey) return
                        event.preventDefault()
                        window.getSelection()?.removeAllRanges()
                        selection.selectCellRange(cell.id)
                      }}
                      onMouseEnter={() => {
                        if (!locked) setCurrentCellId(cell.id)
                      }}
                      onMouseOver={() => {
                        if (!locked) setCurrentCellId(cell.id)
                      }}
                    >
                      <TableCellEditable
                        cellId={cell.id}
                        composingCellRef={composingCellRef}
                        disabled={disabled}
                        historyKey={`${block.id}:cell:${cell.id}`}
                        html={cell.html}
                        onCommit={commitCell}
                        onKeyDown={handleCellKeyDown}
                        readOnly={readOnly}
                      />
                    </Cell>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!readOnly ? (
        <>
          {!locked &&
          currentArea &&
          currentCellId &&
          edgePositions?.cellId === currentCellId ? (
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
          ) : null}
          <div className="block-editor__table-resize-controls">
            {Array.from({ length: dimensions.columns }, (_, index) => {
              const edge = columnEdges[index]
              const measuredWidth = columnWidthsRef.current[index] ?? 0
              const width = Math.round(measuredWidth) || Number.parseInt(block.columnWidths[index] ?? '', 10) || 160
              return (
                <div
                  key={index}
                  aria-disabled={disabled || undefined}
                  aria-label={text.table.resizeColumn(index + 1)}
                  aria-valuenow={width}
                  aria-valuemin={64}
                  aria-valuemax={640}
                  onKeyDown={(event) => {
                    if (locked || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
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
                        : `${((index + 1) / dimensions.columns) * 100}%`,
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
          {menu.menuOpen && activeCell ? (
            <TableToolbar
              alignment={activeCell.align}
              canMerge={actionCellIds.length > 1}
              canSplit={activeCell.rowspan > 1 || activeCell.colspan > 1}
              disabled={disabled}
              hasHeader={block.hasHeader}
              menuPoint={menu.menuPoint}
              onAction={menu.runAction}
              onAlignment={(alignment: TextAlign) => {
                if (locked) return
                onChange(
                  setTableCellsAlignment(block, actionCellIds, alignment),
                )
                menu.closeMenu()
              }}
              onToggleHeader={() => {
                if (locked) return
                onChange({ ...block, hasHeader: !block.hasHeader })
                menu.closeMenu()
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  )
}

export const TableBlock = memo(
  TableBlockComponent,
  (previous, next) =>
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly &&
    previous.keymap === next.keymap,
)
