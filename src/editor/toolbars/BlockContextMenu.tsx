import {
  autoUpdate,
  useFloating,
} from '@floating-ui/react-dom'
import {
  Bold,
  ChevronRight,
  Code2,
  Copy,
  CopyPlus,
  ClipboardPaste,
  ImageOff,
  ImageUp,
  Italic,
  Move,
  Repeat,
  Scissors,
  Strikethrough,
  Trash2,
  Underline,
} from 'lucide-react'
import {
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import { isBlockEmpty } from '@/model/blockModel'
import type { BulkInlineFormat } from '@/model/commands'
import { canConvertSelectedBlocks } from '@/model/conversion'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { BlockContextMenuState } from '../interactions/useEditorContextMenus'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import { text } from '../text'
import { blockTypeActions } from './blockTypeActions'
import {
  activateMenuButton,
  getFocusableMenuItems,
  moveMenuFocus,
} from './menuNavigation'
import {
  contextMenuMiddleware,
  submenuMiddleware,
} from './menuPositioning'

type BlockContextMenuProps = {
  menu: BlockContextMenuState
  model: BlockEditorModel
  interactions: BlockEditorInteractions
  imageUpload: EditorImageUpload
}

type SubmenuKey = 'convert' | 'format'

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

export const BlockContextMenu = ({
  menu,
  model,
  interactions,
  imageUpload,
}: BlockContextMenuProps) => {
  const [submenu, setSubmenu] = useState<SubmenuKey | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const submenuRef = useRef<HTMLDivElement | null>(null)
  const submenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const menuMotionRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'top-left',
  })
  const submenuMotionRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'left',
    active: submenu !== null,
  })
  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: contextMenuMiddleware,
    whileElementsMounted: autoUpdate,
  })
  const submenuFloating = useFloating({
    open: submenu !== null,
    placement: 'right-start',
    strategy: 'fixed',
    transform: false,
    middleware: submenuMiddleware,
    whileElementsMounted: autoUpdate,
  })
  const reference = useMemo(
    () => ({
      contextElement: model.editorRef.current ?? undefined,
      getBoundingClientRect: () => ({
        x: menu.x,
        y: menu.y,
        left: menu.x,
        top: menu.y,
        width: 0,
        height: 0,
        right: menu.x,
        bottom: menu.y,
        toJSON: () => ({}),
      }),
    }),
    [menu.x, menu.y, model.editorRef],
  )
  const { dismissContextMenu, dispatchAction } = interactions

  useEffect(() => {
    refs.setReference(reference)
    return () => refs.setReference(null)
  }, [reference, refs])

  useEffect(() => {
    getFocusableMenuItems(menuRef.current)[0]?.focus()
    window.getSelection()?.removeAllRanges()
  }, [])

  useEffect(() => {
    if (!submenu) return
    getFocusableMenuItems(submenuRef.current)[0]?.focus()
    window.getSelection()?.removeAllRanges()
  }, [submenu])

  const block =
    menu.kind === 'block'
      ? model.blocks.find((item) => item.id === menu.blockId)
      : undefined
  const selectedIds =
    menu.kind === 'selection'
      ? model.selectedBlockIds
      : block
        ? [block.id]
        : []
  const selectedBlocks =
    menu.kind === 'selection'
      ? model.blocks.filter((item) => selectedIds.includes(item.id))
      : block
        ? [block]
        : []

  useEffect(() => {
    if (menu.kind === 'block' && !block) {
      dismissContextMenu({ keepSelection: true })
    }
    if (menu.kind === 'selection' && selectedBlocks.length === 0) {
      dismissContextMenu({ keepSelection: true })
    }
  }, [block, dismissContextMenu, menu.kind, selectedBlocks.length])

  const closeMenu = () => {
    submenuFloating.refs.setReference(null)
    setSubmenu(null)
    dismissContextMenu({ keepSelection: true })
  }

  const closeWithRestore = () => {
    submenuFloating.refs.setReference(null)
    setSubmenu(null)
    dismissContextMenu({ keepSelection: true, restoreFocus: true })
  }

  const closeSubmenu = (restoreFocus: boolean) => {
    const trigger = submenuTriggerRef.current
    setSubmenu(null)
    submenuFloating.refs.setReference(null)
    if (restoreFocus) trigger?.focus()
  }

  const openSubmenu = (key: SubmenuKey, trigger: HTMLButtonElement) => {
    submenuTriggerRef.current = trigger
    submenuFloating.refs.setReference(trigger)
    setSubmenu(key)
  }

  const toggleSubmenu = (key: SubmenuKey, trigger: HTMLButtonElement) => {
    if (submenu === key) closeSubmenu(true)
    else openSubmenu(key, trigger)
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
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (activateMenuButton(menuRef.current, event.target)) {
        event.preventDefault()
      }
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
      moveMenuFocus(submenuRef.current, event.key === 'ArrowDown' ? 1 : -1)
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
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      activateMenuButton(submenuRef.current, event.target)
    }
  }

  const runAction = (actionId: string) => {
    if (menu.kind === 'block' && block) {
      void dispatchAction(actionId, { scope: 'block', blockId: block.id })
    } else if (menu.kind === 'selection') {
      void dispatchAction(actionId, {
        scope: 'selection',
        selectedBlockIds: selectedIds,
      })
    }
    closeMenu()
  }

  const frequentActions =
    menu.kind === 'block' && block
      ? interactions.getFrequentBlockActions(block.id)
      : []
  const hasFrequentActions = frequentActions.length > 0

  const conversionOptions =
    menu.kind === 'selection'
      ? blockTypeActions
          .map((action) => ({
            action,
            support: canConvertSelectedBlocks(
              model.blocks,
              selectedIds,
              action.choice,
            ),
          }))
          .filter((item) => {
            if (!item.support.allowed) return false
            const choice = item.action.choice
            return selectedBlocks.some(
              (block) =>
                block.type !== choice.type ||
                (block.type === 'heading' && block.level !== choice.level),
            )
          })
      : []

  if (menu.kind === 'block') {
    if (!block) return null
    const blockEmpty = isBlockEmpty(block)
    const disableCutCopy = blockEmpty
    const disableDelete = model.blocks.length === 1 && blockEmpty
    const showImagePlaceholderActions =
      block.type === 'image' && blockEmpty
    return (
      <div
        ref={(element) => {
          menuRef.current = element
          menuMotionRef.current = element
          refs.setFloating(element)
        }}
        aria-label={text.contextMenu.blockLabel}
        className={`block-editor__context-menu block-editor__context-menu--block${hasFrequentActions ? ' block-editor__context-menu--grid' : ''}`}
        role="menu"
        style={floatingStyles}
        onKeyDown={handleMainKeyDown}
      >
        {hasFrequentActions ? (
          <>
            <div
              aria-label={text.contextMenu.frequent}
              className="block-editor__context-section"
              role="group"
            >
              <div className="block-editor__context-title">
                {text.contextMenu.frequent}
              </div>
              <div className="block-editor__context-grid">
                {frequentActions.map((action) => {
                  const Icon = action.icon
                  return (
                    <button
                      key={action.id}
                      aria-label={action.label}
                      className="block-editor__context-grid-item"
                      data-action-id={action.id}
                      role="menuitem"
                      title={action.label}
                      type="button"
                      onClick={() => runAction(action.id)}
                    >
                      <Icon aria-hidden="true" />
                      <span>{action.shortLabel}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="block-editor__menu-separator" role="separator" />
          </>
        ) : null}
        <button
          aria-label={text.contextMenu.cut}
          className="block-editor__menu-item"
          disabled={disableCutCopy}
          role="menuitem"
          title={text.contextMenu.cut}
          type="button"
          onClick={() => {
            void interactions.cutSelectedBlocks()
            closeMenu()
          }}
        >
          <Scissors aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.cut}
          </span>
        </button>
        <button
          aria-label={text.contextMenu.copy}
          className="block-editor__menu-item"
          disabled={disableCutCopy}
          role="menuitem"
          title={text.contextMenu.copy}
          type="button"
          onClick={() => {
            void interactions.copySelectedBlocks()
            closeMenu()
          }}
        >
          <Copy aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.copy}
          </span>
        </button>
        <button
          aria-label={text.contextMenu.paste}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.contextMenu.paste}
          type="button"
          onClick={() => {
            const targetId = block.id
            closeMenu()
            void interactions.pasteBlocksFromClipboard(targetId)
          }}
        >
          <ClipboardPaste aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.paste}
          </span>
        </button>
        <button
          aria-label={text.contextMenu.delete}
          className="block-editor__menu-item block-editor__toolbar-danger"
          disabled={disableDelete}
          role="menuitem"
          title={text.contextMenu.delete}
          type="button"
          onClick={() => {
            closeMenu()
            if (block.type === 'image') {
              imageUpload.setRemoveBlock(block)
            } else {
              model.deleteToolbarBlock(block.id)
            }
          }}
        >
          <Trash2 aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.delete}
          </span>
        </button>
        {showImagePlaceholderActions ? (
          <>
            <div className="block-editor__menu-separator" role="separator" />
            <button
              aria-label={text.contextMenu.replaceImage}
              className="block-editor__menu-item"
              role="menuitem"
              title={text.contextMenu.replaceImage}
              type="button"
              onClick={() => {
                closeMenu()
                imageUpload.openReplace(block.id)
              }}
            >
              <ImageUp aria-hidden="true" />
              <span className="block-editor__menu-label">
                {text.contextMenu.replaceImage}
              </span>
            </button>
            <button
              aria-label={text.contextMenu.removeImage}
              className="block-editor__menu-item"
              role="menuitem"
              title={text.contextMenu.removeImage}
              type="button"
              onClick={() => {
                closeMenu()
                imageUpload.setRemoveBlock(block)
              }}
            >
              <ImageOff aria-hidden="true" />
              <span className="block-editor__menu-label">
                {text.contextMenu.removeImage}
              </span>
            </button>
          </>
        ) : null}
      </div>
    )
  }

  if (selectedBlocks.length === 0) return null

  const convertDisabled = conversionOptions.length === 0
  return (
    <>
      <div
        ref={(element) => {
          menuRef.current = element
          menuMotionRef.current = element
          refs.setFloating(element)
        }}
        aria-label={text.contextMenu.selectionLabel}
        className="block-editor__context-menu block-editor__context-menu--selection"
        role="menu"
        style={floatingStyles}
        onKeyDown={handleMainKeyDown}
      >
        <button
          aria-label={text.contextMenu.cut}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.contextMenu.cut}
          type="button"
          onClick={() => {
            void interactions.cutSelectedBlocks()
            closeMenu()
          }}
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
          onClick={() => {
            void interactions.copySelectedBlocks()
            closeMenu()
          }}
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
          onClick={() => runAction('block:duplicate')}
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
          onClick={() => {
            closeMenu()
            model.beginMove()
          }}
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
          onClick={(event) => toggleSubmenu('convert', event.currentTarget)}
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
          onClick={(event) => toggleSubmenu('format', event.currentTarget)}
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
          onClick={() => {
            closeMenu()
            model.deleteSelectedBlocks()
          }}
        >
          <Trash2 aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.contextMenu.delete}
          </span>
        </button>
      </div>
      {submenu ? (
        <div
          ref={(element) => {
            submenuRef.current = element
            submenuMotionRef.current = element
            submenuFloating.refs.setFloating(element)
          }}
          aria-label={
            submenu === 'convert'
              ? text.contextMenu.convertMenu
              : text.contextMenu.formatMenu
          }
          className="block-editor__context-menu block-editor__context-submenu"
          role="menu"
          style={submenuFloating.floatingStyles}
          onKeyDown={handleSubmenuKeyDown}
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
                    onClick={() => {
                      void dispatchAction(
                        action.id,
                        { scope: 'selection', selectedBlockIds: selectedIds },
                      )
                      closeMenu()
                    }}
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
                    onClick={() => {
                      model.formatSelected(action.tag)
                      closeMenu()
                    }}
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
