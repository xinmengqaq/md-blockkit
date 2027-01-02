import type { HostItem } from '../actions/hostActions'
import { HostButtons } from '../actions/HostButtons'
import {
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import {
  Bold,
  ChevronRight,
  Code2,
  Copy,
  CopyPlus,
  Italic,
  Move,
  Repeat,
  Scissors,
  Strikethrough,
  Trash2,
  Underline,
} from 'lucide-react'

import type { BulkInlineFormat } from '@/model/commands'
import { canConvertSelectedBlocks } from '@/model/conversion'
import { blockTypeActions } from './blockTypeActions'
import { text } from '../text'

export type ContextSubmenuKey = 'convert' | 'format'

export type ConversionOption = {
  action: (typeof blockTypeActions)[number]
  support: ReturnType<typeof canConvertSelectedBlocks>
}

const bulkFormatActions = [
  { tag: 'strong', label: text.textMenu.bold, icon: Bold },
  { tag: 'em', label: text.textMenu.italic, icon: Italic },
  { tag: 'u', label: text.textMenu.underline, icon: Underline },
  { tag: 'del', label: text.textMenu.strikethrough, icon: Strikethrough },
  { tag: 'code', label: text.textMenu.inlineCode, icon: Code2 },
] satisfies Array<{
  tag: BulkInlineFormat
  label: string
  icon: typeof Bold
}>

type SelectionMenuPanelProps = {
  conversionOptions: ConversionOption[]
  submenu: ContextSubmenuKey | null
  convertDisabled: boolean
  floatingStyles: CSSProperties
  submenuFloatingStyles: CSSProperties
  setMenuElement: (element: HTMLDivElement | null) => void
  setSubmenuElement: (element: HTMLDivElement | null) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  onSubmenuKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  onCut: () => void
  hostItems?: HostItem[]
  onCopy: () => void
  onDuplicate: () => void
  onMove: () => void
  onToggleConvert: (trigger: HTMLButtonElement) => void
  onToggleFormat: (trigger: HTMLButtonElement) => void
  onDelete: () => void
  onConvert: (actionId: string) => void
  onFormat: (tag: BulkInlineFormat) => void
}

export const SelectionMenuPanel = ({
  conversionOptions,
  submenu,
  convertDisabled,
  floatingStyles,
  submenuFloatingStyles,
  setMenuElement,
  setSubmenuElement,
  onKeyDown,
  onSubmenuKeyDown,
  onCut,
  hostItems,
  onCopy,
  onDuplicate,
  onMove,
  onToggleConvert,
  onToggleFormat,
  onDelete,
  onConvert,
  onFormat,
}: SelectionMenuPanelProps) => {
  return (
    <>
      <div
        ref={setMenuElement}
        aria-label={text.contextMenu.selectionLabel}
        className="block-editor__context-menu block-editor__context-menu--selection"
        role="menu"
        style={floatingStyles}
        onKeyDown={onKeyDown}
      >
        {hostItems?.length ? <HostButtons menu="context" items={hostItems} /> : null}
        <button
          aria-label={text.contextMenu.cut}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.contextMenu.cut}
          type="button"
          onClick={onCut}
        >
          <Scissors aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.cut}
          </span>
        </button>
        <button
          aria-label={text.contextMenu.copy}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.contextMenu.copy}
          type="button"
          onClick={onCopy}
        >
          <Copy aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.copy}
          </span>
        </button>
        <button
          aria-label={text.contextMenu.duplicate}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.contextMenu.duplicate}
          type="button"
          onClick={onDuplicate}
        >
          <CopyPlus aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.duplicate}
          </span>
        </button>
        <button
          aria-label={text.contextMenu.move}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.contextMenu.move}
          type="button"
          onClick={onMove}
        >
          <Move aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.move}
          </span>
        </button>
        <button
          aria-expanded={submenu === 'convert'}
          aria-haspopup="menu"
          aria-label={text.contextMenu.convert}
          className="block-editor__menu-item"
          data-submenu-trigger="convert"
          disabled={convertDisabled}
          role="menuitem"
          title={
            convertDisabled
              ? text.selection.convertUnavailable
              : text.contextMenu.convert
          }
          type="button"
          onClick={(event) => onToggleConvert(event.currentTarget)}
        >
          <Repeat aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.convert}
          </span>
          <ChevronRight
            aria-hidden="true"
            className="block-editor__menu-chevron"
          />
        </button>
        <button
          aria-expanded={submenu === 'format'}
          aria-haspopup="menu"
          aria-label={text.contextMenu.format}
          className="block-editor__menu-item"
          data-submenu-trigger="format"
          role="menuitem"
          title={text.contextMenu.format}
          type="button"
          onClick={(event) => onToggleFormat(event.currentTarget)}
        >
          <Bold aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.format}
          </span>
          <ChevronRight
            aria-hidden="true"
            className="block-editor__menu-chevron"
          />
        </button>
        <div className="block-editor__menu-separator" role="separator" />
        <button
          aria-label={text.contextMenu.delete}
          className="block-editor__menu-item block-editor__toolbar-danger"
          role="menuitem"
          title={text.contextMenu.delete}
          type="button"
          onClick={onDelete}
        >
          <Trash2 aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.delete}
          </span>
        </button>
      </div>
      {submenu ? (
        <div
          ref={setSubmenuElement}
          aria-label={
            submenu === 'convert'
              ? text.contextMenu.convertMenu
              : text.contextMenu.formatMenu
          }
          className="block-editor__context-menu block-editor__context-submenu"
          role="menu"
          style={submenuFloatingStyles}
          onKeyDown={onSubmenuKeyDown}
        >
          {submenu === 'convert'
            ? conversionOptions.map(({ action, support }) => {
                const Icon = action.icon
                const reason = support.allowed
                  ? null
                  : text.conversionReasons[support.reason]
                return (
                  <button
                    key={action.id}
                    aria-label={action.label}
                    className="block-editor__menu-item"
                    disabled={!support.allowed}
                    role="menuitem"
                    title={reason ?? action.label}
                    type="button"
                    onClick={() => onConvert(action.id)}
                  >
                    <Icon aria-hidden="true" />
                    <span className="block-editor__menu-label">
                      {action.label}
                    </span>
                  </button>
                )
              })
            : null}
          {submenu === 'format'
            ? bulkFormatActions.map((action) => {
                const Icon = action.icon
                return (
                  <button
                    key={action.tag}
                    aria-label={action.label}
                    className="block-editor__menu-item"
                    role="menuitem"
                    title={action.label}
                    type="button"
                    onClick={() => onFormat(action.tag)}
                  >
                    <Icon aria-hidden="true" />
                    <span className="block-editor__menu-label">
                      {action.label}
                    </span>
                  </button>
                )
              })
            : null}
        </div>
      ) : null}
    </>
  )
}
