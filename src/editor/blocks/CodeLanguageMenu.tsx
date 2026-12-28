import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
} from '@floating-ui/react-dom'
import { Check } from 'lucide-react'
import { useEffect, useRef, type RefObject } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import type { EditorKeymap } from '@/editor/keymap/resolve'
import { text } from '../text'
import type {
  CodeLanguageMenuDecoration,
  CodeLanguageMenuOption,
} from '../types'
import { useIsomorphicLayoutEffect } from '../useIsomorphicLayoutEffect'

const MENU_GAP = 4
const MENU_VIEWPORT_PADDING = 8
const MENU_MAX_HEIGHT = 320

const readMenuMaxHeight = (element: HTMLElement) => {
  const view = element.ownerDocument.defaultView
  if (!view) return MENU_MAX_HEIGHT
  const parsed = Number.parseFloat(
    view
      .getComputedStyle(element)
      .getPropertyValue('--mbk-code-language-menu-max-height'),
  )
  return Number.isFinite(parsed) && parsed > 0 ? parsed : MENU_MAX_HEIGHT
}

const codeLanguageMenuMiddleware = [
  offset(MENU_GAP),
  flip({ padding: MENU_VIEWPORT_PADDING }),
  shift({ padding: MENU_VIEWPORT_PADDING, crossAxis: true }),
  size({
    padding: MENU_VIEWPORT_PADDING,
    apply({ availableHeight, elements }) {
      const configuredMaxHeight = readMenuMaxHeight(elements.floating)
      const maxHeight = Number.isFinite(availableHeight)
        ? Math.max(
            0,
            Math.min(configuredMaxHeight, Math.floor(availableHeight)),
          )
        : configuredMaxHeight
      elements.floating.style.maxHeight = `${maxHeight}px`
      elements.floating.style.overflowY = 'auto'
    },
  }),
]

const cx = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(' ')

type CodeLanguageMenuProps = {
  anchorRef?: RefObject<HTMLElement | null>
  triggerRef: RefObject<HTMLButtonElement | null>
  menuId: string
  options: readonly CodeLanguageMenuOption[]
  activeIndex: number
  decoration?: CodeLanguageMenuDecoration
  keymap: EditorKeymap
  onActiveIndexChange: (index: number) => void
  onClose: (options?: {
    restoreFocus?: boolean
    afterDefault?: boolean
  }) => void
  onSelect: (option: CodeLanguageMenuOption) => void
}

export const CodeLanguageMenu = ({
  anchorRef,
  triggerRef,
  menuId,
  options,
  activeIndex,
  decoration,
  keymap,
  onActiveIndexChange,
  onClose,
  onSelect,
}: CodeLanguageMenuProps) => {
  const menuRef = useRef<HTMLDivElement | null>(null)
  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: codeLanguageMenuMiddleware,
    whileElementsMounted: autoUpdate,
  })

  useIsomorphicLayoutEffect(() => {
    refs.setReference(anchorRef?.current ?? triggerRef.current)
    return () => refs.setReference(null)
  }, [anchorRef, refs, triggerRef])

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      onClose({ restoreFocus: true, afterDefault: true })
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      if (isComposingKeyboardEvent(event)) return
      if (
        event.key === 'Escape' ||
        keymap.matches('editor:close-overlay', event)
      ) {
        event.preventDefault()
        event.stopPropagation()
        onClose({ restoreFocus: true })
        return
      }
      if (event.key === 'Tab') {
        onClose()
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const count = options.length
      if (!count) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopPropagation()
        const direction = event.key === 'ArrowDown' ? 1 : -1
        onActiveIndexChange((activeIndex + direction + count) % count)
        return
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        onActiveIndexChange(event.key === 'Home' ? 0 : count - 1)
        return
      }
      if (event.key === 'Enter' || event.key === ' ') {
        const option = options[activeIndex]
        if (!option) return
        event.preventDefault()
        event.stopPropagation()
        onSelect(option)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [
    activeIndex,
    keymap,
    onActiveIndexChange,
    onClose,
    onSelect,
    options,
    triggerRef,
  ])

  useEffect(() => {
    const list = menuRef.current
    if (!list) return
    const option = list.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`,
    )
    if (!option) return
    const listRect = list.getBoundingClientRect()
    const optionRect = option.getBoundingClientRect()
    const viewTop = listRect.top + list.clientTop
    const viewBottom = viewTop + list.clientHeight
    if (optionRect.top < viewTop) {
      list.scrollTop -= viewTop - optionRect.top
    } else if (optionRect.bottom > viewBottom) {
      list.scrollTop += optionRect.bottom - viewBottom
    }
  }, [activeIndex])

  return (
    <div
      ref={(element) => {
        menuRef.current = element
        refs.setFloating(element)
      }}
      aria-label={text.code.languageOptionsLabel}
      className={cx(
        'block-editor__code-language-menu',
        decoration?.menuClassName,
      )}
      id={menuId}
      role="listbox"
      style={floatingStyles}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {options.map((option, index) => {
        const active = index === activeIndex
        const customClassName =
          typeof decoration?.optionClassName === 'function'
            ? decoration.optionClassName(option)
            : decoration?.optionClassName
        const decorationNode = decoration?.renderOptionDecoration?.(option)
        const hasDecoration =
          decorationNode !== null &&
          decorationNode !== undefined &&
          decorationNode !== false
        return (
          <button
            key={option.value === '' ? '\u0000plain' : option.value}
            aria-selected={option.selected}
            className={cx(
              'block-editor__code-language-option',
              active && 'is-active',
              option.selected && 'is-selected',
              customClassName,
            )}
            data-language={option.value}
            data-option-index={index}
            id={`${menuId}-option-${index}`}
            role="option"
            tabIndex={-1}
            type="button"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onSelect(option)
            }}
            onMouseDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
            onMouseEnter={() => onActiveIndexChange(index)}
          >
            <span className="block-editor__code-language-option-label">
              {option.label}
            </span>
            {hasDecoration ? (
              <span className="block-editor__code-language-option-decoration">
                {decorationNode}
              </span>
            ) : null}
            {option.selected ? (
              <Check
                aria-hidden="true"
                className="block-editor__code-language-option-check"
              />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
