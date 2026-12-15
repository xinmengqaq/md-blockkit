import {
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  memo,
  useEffect,
  useMemo,
  useRef,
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
import type { TableBlock as TableBlockType, TextAlign } from '@/model/types'
import { TableToolbar } from './TableToolbar'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'
import { useTableColumnResize } from './useTableColumnResize'
import { useTableMenu } from './useTableMenu'
import { useTableSelection } from './useTableSelection'

type TableBlockProps = {
  block: TableBlockType
  disabled: boolean
  readOnly: boolean
  onChange: (block: TableBlockType, options?: HistoryCommitOptions) => void
  onDelete: () => void
  onRevertHistoryGroup?: (key: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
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

const TableBlockComponent = ({
  block,
  disabled,
  readOnly,
  onChange,
  onDelete,
  onRevertHistoryGroup,
  onKeyDown,
}: TableBlockProps) => {
  const wrapRef = useRef<HTMLDivElement>(null)
  const composingCellRef = useRef<string | null>(null)
  const locked = readOnly || disabled
  const selection = useTableSelection(block)
  const { beginColumnDrag } = useTableColumnResize(
    block,
    onChange,
    locked,
    onRevertHistoryGroup,
  )
  const areas = useMemo(() => getTableCellAreas(block), [block])
  const dimensions = useMemo(() => getTableDimensions(block), [block])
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
  const { clearSelection } = selection
  const { closeMenu } = menu

  useEffect(() => {
    if (!locked) return
    clearSelection()
    closeMenu()
  }, [clearSelection, closeMenu, locked])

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
          currentRow.map((currentCell) =>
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
    if (event.nativeEvent.isComposing) {
      onKeyDown(event)
      return
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === 'Enter' &&
      activeArea
    ) {
      event.preventDefault()
      onChange(
        insertTableRow(
          block,
          activeArea.row,
          event.shiftKey ? 'before' : 'after',
        ),
      )
      return
    }
    if (event.key === 'Tab') {
      const inputs = Array.from(
        wrapRef.current?.querySelectorAll<HTMLElement>(
          '[data-table-cell-input]',
        ) ?? [],
      )
      const index = inputs.indexOf(event.currentTarget)
      const nextIndex = event.shiftKey ? index - 1 : index + 1
      if (inputs[nextIndex]) {
        event.preventDefault()
        inputs[nextIndex].focus()
      }
    }
    onKeyDown(event)
  }

  const handleContextMenu = (event: ReactMouseEvent, cellId: string) => {
    event.preventDefault()
    if (selection.selectedIds.includes(cellId)) {
      selection.setActiveId(cellId)
      menu.setMenuOpen(true)
      return
    }
    selection.selectCell(cellId, event.shiftKey, true)
    menu.setMenuOpen(true)
  }

  return (
    <div ref={wrapRef} className="block-editor__table-wrap">
      <div className="block-editor__table-scroll">
        <table className="block-editor__table">
          {block.columnWidths.some(Boolean) ? (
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
                      rowSpan={cell.rowspan}
                      style={{ textAlign: cell.align }}
                      onClick={(event) =>
                        !locked && selection.selectCell(cell.id, event.shiftKey)
                      }
                      onContextMenu={(event) =>
                        !locked && handleContextMenu(event, cell.id)
                      }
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
          <div className="block-editor__table-row-controls" aria-hidden="false">
            {Array.from({ length: dimensions.rows + 1 }, (_, index) => (
              <button
                key={index}
                aria-label={
                  index === 0 ? '在第 1 行上方插入' : `在第 ${index} 行下方插入`
                }
                className="block-editor__table-edge-button"
                disabled={disabled}
                style={{ top: `${(index / dimensions.rows) * 100}%` }}
                title="插入行"
                type="button"
                onClick={() => {
                  if (locked) return
                  onChange(
                    insertTableRow(
                      block,
                      Math.max(0, index - 1),
                      index === 0 ? 'before' : 'after',
                    ),
                  )
                }}
              >
                <Plus aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="block-editor__table-column-controls">
            {Array.from({ length: dimensions.columns }, (_, index) => (
              <button
                key={index}
                aria-label={`在第 ${index + 1} 列右侧插入`}
                className="block-editor__table-edge-button"
                disabled={disabled}
                style={{ left: `${((index + 1) / dimensions.columns) * 100}%` }}
                title="插入列"
                type="button"
                onClick={() => {
                  if (locked) return
                  onChange(insertTableColumn(block, index, 'after'))
                }}
              >
                <Plus aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="block-editor__table-resize-controls">
            {Array.from({ length: dimensions.columns }, (_, index) => (
              <div
                key={index}
                aria-disabled={disabled || undefined}
                aria-label={`调整第 ${index + 1} 列宽度`}
                aria-orientation="vertical"
                className="block-editor__table-resize-handle"
                role="separator"
                style={{ left: `${((index + 1) / dimensions.columns) * 100}%` }}
                tabIndex={disabled ? -1 : 0}
                onMouseDown={(event) => {
                  if (locked) return
                  event.preventDefault()
                  beginColumnDrag(
                    index,
                    event.clientX,
                    Number.parseInt(block.columnWidths[index] ?? '', 10) || 160,
                  )
                }}
              />
            ))}
          </div>
          {menu.menuOpen && activeCell ? (
            <TableToolbar
              alignment={activeCell.align}
              canMerge={selection.selectedIds.length > 1}
              canSplit={activeCell.rowspan > 1 || activeCell.colspan > 1}
              disabled={disabled}
              hasHeader={block.hasHeader}
              onAction={menu.runAction}
              onAlignment={(alignment: TextAlign) => {
                if (locked) return
                onChange(
                  setTableCellsAlignment(
                    block,
                    selection.selectedIds,
                    alignment,
                  ),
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
    previous.readOnly === next.readOnly,
)
