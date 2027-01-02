import {
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  memo,
  useMemo,
  useRef,
  useState,
} from 'react'

import {
  getTableCellAreas,
  getTableDimensions,
  setTableCellsAlignment,
} from '@/model/commands'
import type { HistoryCommitOptions } from '@/model/history'
import type {
  TableBlock as TableBlockType,
  TableCell,
  TextAlign,
} from '@/model/types'
import {
  isPointInsideCellSelection,
  isPointInsideTextSelection,
} from '@/editor/selection/contextMenuHit'
import { getEditorSelection } from '@/editor/selection/selectionRange'
import type { EditorKeymap } from '@/editor/keymap/resolve'
import { TableCellEditable } from './TableCellEditable'
import { TableEdgeControls } from './TableEdgeControls'
import { TableResizeHandles } from './TableResizeHandles'
import { TableToolbar } from './TableToolbar'
import { isCellTextTarget, tableMenuInteractiveSelector } from './tableConstants'
import { handleTableCellKeyDown } from './tableCellKeyboard'
import { useTableColumnEdges } from './useTableColumnEdges'
import { useTableColumnResize } from './useTableColumnResize'
import { useTableCellEdgePositions } from './useTableCellEdgePositions'
import { useTableDocumentEvents } from './useTableDocumentEvents'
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
  const pointerDownInsideRef = useRef(false)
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
  const { columnEdges, columnWidthsRef } = useTableColumnEdges(
    block,
    scrollRef,
    dimensions.columns,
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
  const currentArea = currentCellId
    ? areas.find((area) => area.cell.id === currentCellId)
    : undefined
  const { edgePositions, setEdgePositions } = useTableCellEdgePositions({
    block,
    currentArea,
    currentCellId,
    locked,
    wrapRef,
    scrollRef,
  })

  useTableDocumentEvents({
    locked,
    selectedIds: selection.selectedIds,
    currentCellId,
    currentArea,
    menuOpen: menu.menuOpen,
    isContextMenuOpen,
    wrapRef,
    pointerDownInsideRef,
    clearRange,
    clearSelection,
    closeMenu,
    setCurrentCellId,
    setEdgePositions,
    setActiveId,
  })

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

  const handleCellKeyDown = (event: KeyboardEvent<HTMLElement>) =>
    handleTableCellKeyDown(event, {
      locked,
      activeArea,
      block,
      keymap,
      onChange,
      onKeyDown,
      wrapRef,
      selectedIds: selection.selectedIds,
      clearRange,
    })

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
          <TableEdgeControls
            block={block}
            locked={locked}
            disabled={disabled}
            currentArea={currentArea}
            currentCellId={currentCellId}
            edgePositions={edgePositions}
            onChange={onChange}
          />
          <TableResizeHandles
            block={block}
            locked={locked}
            disabled={disabled}
            columns={dimensions.columns}
            columnEdges={columnEdges}
            columnWidthsRef={columnWidthsRef}
            adjustColumn={adjustColumn}
            beginColumnDrag={beginColumnDrag}
          />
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
