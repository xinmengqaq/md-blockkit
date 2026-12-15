import {
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react-dom'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronRight,
  Code2,
  CopyPlus,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Image,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Plus,
  Quote,
  Repeat,
  Table,
  Trash2,
} from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { canConvertBlock } from '@/model/conversion'
import type {
  BlockType,
  BlockTypeChoice,
  EditorBlock,
  HeadingLevel,
} from '@/model/types'
import { text } from '../text'

export type BlockSelectionModifiers = {
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

type BlockToolbarProps = {
  block: EditorBlock
  open: boolean
  disabled: boolean
  disableMoveUp: boolean
  disableMoveDown: boolean
  disableDelete: boolean
  selected: boolean
  onToggle: (modifiers: BlockSelectionModifiers) => void
  onClose: () => void
  onConvert: (choice: BlockTypeChoice) => void
  onInsert: (type: BlockType) => void
  onMove: (direction: 'up' | 'down') => void
  onDuplicate: () => void
  onDelete: () => void
}

type SubmenuKey = 'move' | 'convert' | 'insert'

const typeActions = [
  { label: text.blockMenu.convertToParagraph, type: 'paragraph', icon: Pilcrow },
  { label: text.blockMenu.convertToHeading1, type: 'heading', level: 1, icon: Heading1 },
  { label: text.blockMenu.convertToHeading2, type: 'heading', level: 2, icon: Heading2 },
  { label: text.blockMenu.convertToHeading3, type: 'heading', level: 3, icon: Heading3 },
  { label: text.blockMenu.convertToHeading4, type: 'heading', level: 4, icon: Heading4 },
  { label: text.blockMenu.convertToQuote, type: 'quote', icon: Quote },
  { label: text.blockMenu.convertToUnorderedList, type: 'unordered-list', icon: List },
  { label: text.blockMenu.convertToOrderedList, type: 'ordered-list', icon: ListOrdered },
  { label: text.blockMenu.convertToTaskList, type: 'task-list', icon: ListChecks },
] satisfies Array<{
  label: string
  type: BlockType
  level?: HeadingLevel
  icon: typeof Pilcrow
}>

const insertActions = [
  { label: text.blockMenu.insertCode, type: 'code', icon: Code2 },
  { label: text.blockMenu.insertImage, type: 'image', icon: Image },
  { label: text.blockMenu.insertTable, type: 'table', icon: Table },
  { label: text.blockMenu.insertDivider, type: 'divider', icon: Minus },
] satisfies Array<{
  label: string
  type: BlockType
  icon: typeof Pilcrow
}>

const isCurrentType = (block: EditorBlock, choice: BlockTypeChoice) =>
  block.type === choice.type &&
  (block.type !== 'heading' || block.level === choice.level)

const getFocusableMenuItems = (root: HTMLElement | null) =>
  Array.from(
    root?.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitem"]:not(:disabled)',
    ) ?? [],
  )

const moveMenuFocus = (
  root: HTMLElement | null,
  direction: 1 | -1,
  edge?: 'first' | 'last',
) => {
  const items = getFocusableMenuItems(root)
  if (!items.length) return
  const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
  if (edge === 'first') {
    items[0]?.focus()
    return
  }
  if (edge === 'last') {
    items.at(-1)?.focus()
    return
  }
  const nextIndex =
    currentIndex < 0
      ? direction > 0
        ? 0
        : items.length - 1
      : (currentIndex + direction + items.length) % items.length
  items[nextIndex]?.focus()
}

const submenuLabels: Record<SubmenuKey, string> = {
  move: text.blockMenu.move,
  convert: text.blockMenu.convert,
  insert: text.blockMenu.insert,
}

export const BlockToolbar = ({
  block,
  open,
  selected,
  disabled,
  disableMoveUp,
  disableMoveDown,
  disableDelete,
  onToggle,
  onClose,
  onConvert,
  onInsert,
  onMove,
  onDuplicate,
  onDelete,
}: BlockToolbarProps) => {
  const [submenu, setSubmenu] = useState<SubmenuKey | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const submenuRef = useRef<HTMLDivElement | null>(null)
  const submenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const { refs, floatingStyles } = useFloating({
    open,
    placement: 'bottom-start',
    strategy: 'fixed',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  })
  const submenuFloating = useFloating({
    open: submenu !== null,
    placement: 'right-start',
    strategy: 'fixed',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  })

  useEffect(() => {
    if (!open) {
      setSubmenu(null)
      submenuFloating.refs.setReference(null)
      return
    }
    const first = getFocusableMenuItems(menuRef.current)[0]
    first?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- floating refs are stable
  }, [open])

  useEffect(() => {
    if (!submenu) return
    const first = getFocusableMenuItems(submenuRef.current)[0]
    first?.focus()
  }, [submenu])

  const closeSubmenu = (restoreFocus: boolean) => {
    const trigger = submenuTriggerRef.current
    setSubmenu(null)
    submenuFloating.refs.setReference(null)
    if (restoreFocus) trigger?.focus()
  }

  const openSubmenu = (
    key: SubmenuKey,
    trigger: HTMLButtonElement,
  ) => {
    submenuTriggerRef.current = trigger
    submenuFloating.refs.setReference(trigger)
    setSubmenu(key)
  }

  const run = (action: () => void) => {
    setSubmenu(null)
    submenuFloating.refs.setReference(null)
    action()
    onClose()
  }

  const closeWithRestore = () => {
    submenuFloating.refs.setReference(null)
    setSubmenu(null)
    onClose()
    triggerRef.current?.focus()
  }

  const handleMainKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (submenu) closeSubmenu(true)
      else closeWithRestore()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveMenuFocus(menuRef.current, event.key === 'ArrowDown' ? 1 : -1)
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      moveMenuFocus(
        menuRef.current,
        1,
        event.key === 'Home' ? 'first' : 'last',
      )
      return
    }
    if (event.key === 'ArrowRight') {
      const active = document.activeElement as HTMLElement | null
      const key = active?.dataset.submenuTrigger as SubmenuKey | undefined
      if (key && active instanceof HTMLButtonElement) {
        event.preventDefault()
        openSubmenu(key, active)
      }
      return
    }
    if (event.key === 'ArrowLeft' && submenu) {
      event.preventDefault()
      event.stopPropagation()
      closeSubmenu(true)
    }
  }

  const handleSubmenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault()
      event.stopPropagation()
      closeSubmenu(true)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      moveMenuFocus(
        submenuRef.current,
        event.key === 'ArrowDown' ? 1 : -1,
      )
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      event.stopPropagation()
      moveMenuFocus(
        submenuRef.current,
        1,
        event.key === 'Home' ? 'first' : 'last',
      )
    }
  }

  const toggleSubmenu = (
    key: SubmenuKey,
    trigger: HTMLButtonElement,
  ) => {
    if (submenu === key) closeSubmenu(true)
    else openSubmenu(key, trigger)
  }

  return (
    <>
      <button
        ref={(element) => {
          triggerRef.current = element
          refs.setReference(element)
        }}
        aria-expanded={open}
        aria-pressed={selected}
        aria-label={text.blockMenu.open}
        className="block-editor__block-handle"
        disabled={disabled}
        title={text.blockMenu.label}
        type="button"
        onClick={(event) =>
          onToggle({
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            shiftKey: event.shiftKey,
          })
        }
      >
        <GripVertical aria-hidden="true" />
      </button>
      {open ? (
        <>
          <div
            ref={(element) => {
              menuRef.current = element
              refs.setFloating(element)
            }}
            aria-label={text.blockMenu.label}
            className="block-editor__block-menu block-editor__block-toolbar"
            role="menu"
            style={floatingStyles}
            onKeyDown={handleMainKeyDown}
          >
            <button
              aria-label={text.blockMenu.duplicate}
              className="block-editor__menu-item"
              disabled={disabled}
              role="menuitem"
              type="button"
              onClick={() => run(onDuplicate)}
            >
              <CopyPlus aria-hidden="true" />
              <span className="block-editor__menu-label">
                {text.blockMenu.duplicate}
              </span>
            </button>
            <button
              aria-expanded={submenu === 'move'}
              aria-haspopup="menu"
              aria-label={text.blockMenu.move}
              className="block-editor__menu-item"
              data-submenu-trigger="move"
              disabled={disabled}
              role="menuitem"
              type="button"
              onClick={(event) => toggleSubmenu('move', event.currentTarget)}
            >
              <ArrowUpDown aria-hidden="true" />
              <span className="block-editor__menu-label">
                {text.blockMenu.move}
              </span>
              <ChevronRight
                aria-hidden="true"
                className="block-editor__menu-chevron"
              />
            </button>
            <button
              aria-expanded={submenu === 'convert'}
              aria-haspopup="menu"
              aria-label={text.blockMenu.convert}
              className="block-editor__menu-item"
              data-submenu-trigger="convert"
              disabled={disabled}
              role="menuitem"
              type="button"
              onClick={(event) => toggleSubmenu('convert', event.currentTarget)}
            >
              <Repeat aria-hidden="true" />
              <span className="block-editor__menu-label">
                {text.blockMenu.convert}
              </span>
              <ChevronRight
                aria-hidden="true"
                className="block-editor__menu-chevron"
              />
            </button>
            <button
              aria-expanded={submenu === 'insert'}
              aria-haspopup="menu"
              aria-label={text.blockMenu.insert}
              className="block-editor__menu-item"
              data-submenu-trigger="insert"
              disabled={disabled}
              role="menuitem"
              type="button"
              onClick={(event) => toggleSubmenu('insert', event.currentTarget)}
            >
              <Plus aria-hidden="true" />
              <span className="block-editor__menu-label">
                {text.blockMenu.insert}
              </span>
              <ChevronRight
                aria-hidden="true"
                className="block-editor__menu-chevron"
              />
            </button>
            <div className="block-editor__menu-separator" role="separator" />
            <button
              aria-label={text.blockMenu.deleteBlock}
              className="block-editor__menu-item block-editor__toolbar-danger"
              disabled={disabled || disableDelete}
              role="menuitem"
              type="button"
              onClick={() => run(onDelete)}
            >
              <Trash2 aria-hidden="true" />
              <span className="block-editor__menu-label">
                {text.blockMenu.deleteBlock}
              </span>
            </button>
          </div>
          {submenu ? (
            <div
              ref={(element) => {
                submenuRef.current = element
                submenuFloating.refs.setFloating(element)
              }}
              aria-label={submenuLabels[submenu]}
              className="block-editor__block-menu block-editor__block-submenu"
              role="menu"
              style={submenuFloating.floatingStyles}
              onKeyDown={handleSubmenuKeyDown}
            >
              {submenu === 'move' ? (
                <>
                  <button
                    aria-label={text.blockMenu.moveUp}
                    className="block-editor__menu-item"
                    disabled={disabled || disableMoveUp}
                    role="menuitem"
                    type="button"
                    onClick={() => run(() => onMove('up'))}
                  >
                    <ArrowUp aria-hidden="true" />
                    <span className="block-editor__menu-label">
                      {text.blockMenu.moveUp}
                    </span>
                  </button>
                  <button
                    aria-label={text.blockMenu.moveDown}
                    className="block-editor__menu-item"
                    disabled={disabled || disableMoveDown}
                    role="menuitem"
                    type="button"
                    onClick={() => run(() => onMove('down'))}
                  >
                    <ArrowDown aria-hidden="true" />
                    <span className="block-editor__menu-label">
                      {text.blockMenu.moveDown}
                    </span>
                  </button>
                </>
              ) : null}
              {submenu === 'convert'
                ? typeActions.map((action) => {
                    const Icon = action.icon
                    const support = canConvertBlock(block, action)
                    const reason = support.allowed
                      ? null
                      : text.conversionReasons[support.reason]
                    const current = isCurrentType(block, action)
                    const label = reason
                      ? `${action.label}（${reason}）`
                      : action.label
                    return (
                      <button
                        key={`${action.type}-${action.level ?? ''}`}
                        aria-current={current ? 'true' : undefined}
                        aria-label={label}
                        className="block-editor__menu-item block-editor__menu-item--convert"
                        disabled={disabled || !support.allowed}
                        role="menuitem"
                        title={reason ?? action.label}
                        type="button"
                        onClick={() => run(() => onConvert(action))}
                      >
                        <Icon aria-hidden="true" />
                        <span className="block-editor__menu-content">
                          <span className="block-editor__menu-label">
                            {action.label}
                          </span>
                          {reason ? (
                            <span className="block-editor__menu-reason">
                              {reason}
                            </span>
                          ) : null}
                        </span>
                        {current ? (
                          <Check
                            aria-hidden="true"
                            className="block-editor__menu-chevron"
                          />
                        ) : null}
                      </button>
                    )
                  })
                : null}
              {submenu === 'insert'
                ? insertActions.map((action) => {
                    const Icon = action.icon
                    return (
                      <button
                        key={action.type}
                        aria-label={action.label}
                        className="block-editor__menu-item"
                        disabled={disabled}
                        role="menuitem"
                        type="button"
                        onClick={() => run(() => onInsert(action.type))}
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
      ) : null}
    </>
  )
}
