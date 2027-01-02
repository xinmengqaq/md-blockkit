import type { HostItem } from '../actions/hostActions'
import { HostButtons } from '../actions/HostButtons'
import {
  autoUpdate,
  useFloating,
} from '@floating-ui/react-dom'
import {
  Bold,
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  FileText,
  FileCode,
  Search,
  Highlighter,
  Italic,
  Link,
  Palette,
  RemoveFormatting,
  Scissors,
  Strikethrough,
  Underline,
  Unlink,
} from 'lucide-react'
import {
  type KeyboardEvent,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import type { InlineFormatTag } from '@/editor/selection/inlineFormat'
import { ColorSwatchesContext } from '../colorSwatches'
import type { TextContextMenuState } from '../interactions/useEditorContextMenus'
import { resolveEditorSelection } from '../selection/selectionRange'
import { text } from '../text'
import {
  activateMenuButton,
  getFocusableMenuItems,
  moveMenuFocus,
} from './menuNavigation'
import { contextMenuMiddleware } from './menuPositioning'

type TextContextMenuProps = {
  menu: TextContextMenuState
  onClose: () => void
  onToggleFormat: (format: InlineFormatTag) => void
  onClearFormat: () => void
  onSetLink: () => void
  onRemoveLink: () => void
  onSetStyle: (
    property: 'color' | 'background-color',
    value: string,
  ) => void
  hostItems?: HostItem[]
  onCopy: (format?: 'plain' | 'markdown') => void
  onFind?: () => void
  onCut: () => void
  onPaste: () => void
}

const formatActions = [
  { format: 'strong', label: text.textMenu.bold, icon: Bold },
  { format: 'em', label: text.textMenu.italic, icon: Italic },
  { format: 'u', label: text.textMenu.underline, icon: Underline },
  { format: 'del', label: text.textMenu.strikethrough, icon: Strikethrough },
  { format: 'code', label: text.textMenu.inlineCode, icon: Code2 },
] satisfies Array<{
  format: InlineFormatTag
  label: string
  icon: typeof Bold
}>

const focusableSelector =
  'button[role="menuitem"]:not(:disabled), button.block-editor__color-swatch:not(:disabled)'

export const TextContextMenu = ({
  menu,
  onClose,
  onToggleFormat,
  onClearFormat,
  onSetLink,
  onRemoveLink,
  onSetStyle,
  hostItems,
  onCopy,
  onFind,
  onCut,
  onPaste,
}: TextContextMenuProps) => {
  const [colorMenu, setColorMenu] = useState<
    'color' | 'background-color' | null
  >(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const rootMotionRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'top-left',
  })
  const swatches = useContext(ColorSwatchesContext)
  const initialSelectionRef = useRef(menu.selection)
  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: contextMenuMiddleware,
    whileElementsMounted: autoUpdate,
  })
  const reference = useMemo(
    () => ({
      contextElement: menu.selection.editable,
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
    [menu.selection.editable, menu.x, menu.y],
  )

  useEffect(() => {
    refs.setReference(reference)
    return () => refs.setReference(null)
  }, [reference, refs])

  useEffect(() => {
    const selection = initialSelectionRef.current
    const firstItem = getFocusableMenuItems(
      rootRef.current,
      focusableSelector,
    )[0]
    firstItem?.focus({ preventScroll: true })
    if (selection.editable.isConnected) {
      const resolved = resolveEditorSelection(selection)
      const browserSelection = window.getSelection()
      browserSelection?.removeAllRanges()
      browserSelection?.addRange(resolved.range)
    }
    // 部分浏览器在恢复 contenteditable 选区时会把焦点拉回正文；
    // 选区和焦点都设置好后再把焦点固定回菜单首项。
    firstItem?.focus({ preventScroll: true })
  }, [])

  const closeColorPanel = () => setColorMenu(null)

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (colorMenu) closeColorPanel()
      else onClose()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveMenuFocus(
        rootRef.current,
        event.key === 'ArrowDown' ? 1 : -1,
        undefined,
        focusableSelector,
      )
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      moveMenuFocus(
        rootRef.current,
        1,
        event.key === 'Home' ? 'first' : 'last',
        focusableSelector,
      )
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (activateMenuButton(rootRef.current, event.target)) {
        event.preventDefault()
      }
    }
  }

  const colors = colorMenu === 'color' ? swatches.text : swatches.background
  const colorLabel =
    colorMenu === 'color'
      ? text.textMenu.textColor
      : text.textMenu.backgroundColor

  return (
    <div
      ref={(element) => {
        rootRef.current = element
        rootMotionRef.current = element
        refs.setFloating(element)
      }}
      aria-label={text.textMenu.label}
      className="block-editor__context-menu block-editor__text-menu"
      role="menu"
      style={floatingStyles}
      onKeyDown={handleKeyDown}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="block-editor__context-section" role="group">
        {formatActions.map((action) => {
          const Icon = action.icon
          const active = menu.formats[action.format]
          return (
            <button
              key={action.format}
              aria-label={action.label}
              aria-pressed={active}
              className="block-editor__menu-item block-editor__menu-item--toggle"
              data-format={action.format}
              role="menuitem"
              title={action.label}
              type="button"
              onClick={() => onToggleFormat(action.format)}
            >
              <Icon aria-hidden="true" />
              <span className="block-editor__menu-label">{action.label}</span>
              {active ? (
                <Check
                  aria-hidden="true"
                  className="block-editor__context-check"
                />
              ) : null}
            </button>
          )
        })}
        <button
          aria-label={text.textMenu.clearFormat}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.textMenu.clearFormat}
          type="button"
          onClick={onClearFormat}
        >
          <RemoveFormatting aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.clearFormat}
          </span>
        </button>
      </div>
      <div className="block-editor__menu-separator" role="separator" />
      <div className="block-editor__context-section" role="group">
        <button
          aria-label={text.textMenu.setLink}
          aria-pressed={menu.formats.link}
          className="block-editor__menu-item block-editor__menu-item--toggle"
          role="menuitem"
          title={text.textMenu.setLink}
          type="button"
          onClick={onSetLink}
        >
          <Link aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.setLink}
          </span>
          {menu.formats.link ? (
            <Check
              aria-hidden="true"
              className="block-editor__context-check"
            />
          ) : null}
        </button>
        <button
          aria-label={text.textMenu.removeLink}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.textMenu.removeLink}
          type="button"
          onClick={onRemoveLink}
        >
          <Unlink aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.removeLink}
          </span>
        </button>
      </div>
      <div className="block-editor__menu-separator" role="separator" />
      <div className="block-editor__context-section" role="group">
        <button
          aria-expanded={colorMenu === 'color'}
          aria-haspopup="true"
          aria-label={text.textMenu.textColor}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.textMenu.textColor}
          type="button"
          onClick={() =>
            setColorMenu((current) => (current === 'color' ? null : 'color'))
          }
        >
          <Palette aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.textColor}
          </span>
        </button>
        <button
          aria-expanded={colorMenu === 'background-color'}
          aria-haspopup="true"
          aria-label={text.textMenu.backgroundColor}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.textMenu.backgroundColor}
          type="button"
          onClick={() =>
            setColorMenu((current) =>
              current === 'background-color' ? null : 'background-color',
            )
          }
        >
          <Highlighter aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.backgroundColor}
          </span>
        </button>
        {colorMenu ? (
          <div
            aria-label={colorLabel}
            className="block-editor__context-color-panel"
            role="group"
          >
            {colors.map((color) => (
              <button
                key={color}
                aria-label={text.textMenu.colorOption(colorLabel, color)}
                className="block-editor__color-swatch"
                style={{ backgroundColor: color }}
                title={color}
                type="button"
                onClick={() => onSetStyle(colorMenu, color)}
              />
            ))}
          </div>
        ) : null}
      </div>
      <div className="block-editor__menu-separator" role="separator" />
      <div className="block-editor__context-section" role="group">
        <button
          aria-label={text.textMenu.cut}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.textMenu.cut}
          type="button"
          onClick={onCut}
        >
          <Scissors aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.cut}
          </span>
        </button>
        <button
          aria-label={text.textMenu.copy}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.textMenu.copy}
          type="button"
          onClick={() => onCopy()}
        >
          <Copy aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.copy}
          </span>
        </button>
        <button className="block-editor__menu-item" role="menuitem" type="button" onClick={() => onCopy('plain')}>
          <FileText aria-hidden="true" />
          <span className="block-editor__menu-label">{text.textMenu.copyPlain}</span>
        </button>
        <button className="block-editor__menu-item" role="menuitem" type="button" onClick={() => onCopy('markdown')}>
          <FileCode aria-hidden="true" />
          <span className="block-editor__menu-label">{text.textMenu.copyMarkdown}</span>
        </button>
        {hostItems?.length ? <HostButtons menu="context" items={hostItems} /> : null}
        {onFind && <button className="block-editor__menu-item" role="menuitem" type="button" onClick={onFind}>
          <Search aria-hidden="true" />
          <span className="block-editor__menu-label">{text.search.selection}</span>
        </button>}
        <button
          aria-label={text.textMenu.paste}
          className="block-editor__menu-item"
          role="menuitem"
          title={text.textMenu.paste}
          type="button"
          onClick={onPaste}
        >
          <ClipboardPaste aria-hidden="true" />
          <span className="block-editor__menu-label">
            {text.textMenu.paste}
          </span>
        </button>
      </div>
    </div>
  )
}
