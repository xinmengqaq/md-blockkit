import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Columns3,
  Eraser,
  Merge,
  Rows3,
  Split,
  TableColumnsSplit,
  TableRowsSplit,
  Trash2,
} from 'lucide-react'

import type { RefObject } from 'react'

import { useEnterMotion } from '@/motion'
import type { TextAlign } from '@/model/types'

type TableToolbarProps = {
  disabled?: boolean
  hasHeader: boolean
  canMerge: boolean
  canSplit: boolean
  alignment: TextAlign
  menuPoint: { x: number; y: number } | null
  onAction: (
    action:
      | 'insert-row-before'
      | 'insert-row-after'
      | 'insert-column-before'
      | 'insert-column-after'
      | 'delete-row'
      | 'delete-column'
      | 'merge'
      | 'split'
      | 'clear'
      | 'delete-table',
  ) => void
  onAlignment: (alignment: TextAlign) => void
  onToggleHeader: () => void
}

const ActionButton = ({
  label,
  disabled,
  danger,
  icon: Icon,
  onClick,
}: {
  label: string
  disabled?: boolean
  danger?: boolean
  icon: typeof Rows3
  onClick: () => void
}) => (
  <button
    aria-label={label}
    className={danger ? 'block-editor__table-menu-danger' : undefined}
    disabled={disabled}
    role="menuitem"
    title={label}
    type="button"
    onClick={onClick}
  >
    <Icon aria-hidden="true" />
    <span>{label}</span>
  </button>
)

const TableMenu = ({
  disabled,
  hasHeader,
  canMerge,
  canSplit,
  alignment,
  menuPoint,
  onAction,
  onAlignment,
  onToggleHeader,
  menuRef,
}: TableToolbarProps & { menuRef: RefObject<HTMLDivElement | null> }) => (
  <div
    ref={menuRef}
    aria-label="表格工具"
    className="block-editor__table-menu"
    role="menu"
    style={menuPoint ? { left: menuPoint.x, top: menuPoint.y } : undefined}
  >
    <div className="block-editor__table-menu-section">
      <ActionButton
        disabled={disabled}
        icon={TableRowsSplit}
        label="插入上方行"
        onClick={() => onAction('insert-row-before')}
      />
      <ActionButton
        disabled={disabled}
        icon={Rows3}
        label="插入下方行"
        onClick={() => onAction('insert-row-after')}
      />
      <ActionButton
        disabled={disabled}
        icon={TableColumnsSplit}
        label="插入左侧列"
        onClick={() => onAction('insert-column-before')}
      />
      <ActionButton
        disabled={disabled}
        icon={Columns3}
        label="插入右侧列"
        onClick={() => onAction('insert-column-after')}
      />
      <ActionButton
        disabled={disabled}
        icon={TableRowsSplit}
        label="删除当前行"
        onClick={() => onAction('delete-row')}
      />
      <ActionButton
        disabled={disabled}
        icon={TableColumnsSplit}
        label="删除当前列"
        onClick={() => onAction('delete-column')}
      />
    </div>
    <div className="block-editor__table-menu-section">
      <ActionButton
        disabled={disabled || !canMerge}
        icon={Merge}
        label="合并单元格"
        onClick={() => onAction('merge')}
      />
      <ActionButton
        disabled={disabled || !canSplit}
        icon={Split}
        label="拆分单元格"
        onClick={() => onAction('split')}
      />
      <button
        aria-checked={hasHeader}
        disabled={disabled}
        role="menuitemcheckbox"
        type="button"
        onClick={onToggleHeader}
      >
        <Rows3 aria-hidden="true" />
        <span>表头</span>
      </button>
    </div>
    <div className="block-editor__table-menu-section block-editor__table-menu-align">
      {(
        [
          ['left', '左对齐', AlignLeft],
          ['center', '居中对齐', AlignCenter],
          ['right', '右对齐', AlignRight],
        ] as const
      ).map(([value, label, Icon]) => (
        <button
          key={value}
          aria-checked={alignment === value}
          aria-label={label}
          disabled={disabled}
          role="menuitemradio"
          title={label}
          type="button"
          onClick={() => onAlignment(value)}
        >
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
    <div className="block-editor__table-menu-section">
      <ActionButton
        disabled={disabled}
        icon={Eraser}
        label="清空单元格"
        onClick={() => onAction('clear')}
      />
      <ActionButton
        danger
        disabled={disabled}
        icon={Trash2}
        label="删除表格"
        onClick={() => onAction('delete-table')}
      />
    </div>
  </div>
)

export const TableToolbar = (props: TableToolbarProps) => {
  const menuRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'top-right',
  })
  return <TableMenu {...props} menuRef={menuRef} />
}
