import { Check } from 'lucide-react'
import { useMemo, type RefObject } from 'react'
import {
  autoUpdate,
  useFloating,
  type VirtualElement,
} from '@floating-ui/react-dom'

import { useEnterMotion } from '@/motion'
import type { EditorBlock } from '@/model/types'
import { text } from '@/text'
import { sameChoice } from '../actions/definitions'
import { slashMenuGroups, type SlashMenuItem } from '../actions/slashMenuItems'
import {
  findSlashBlockElement,
  measureSlashAnchorRect,
  toClientRectObject,
} from '../interactions/slashMenuDom'
import type { SlashMenuAnchorRect } from '../interactions/slashMenuTypes'
import { createMenuMiddleware } from './menuPositioning'

const slashMenuMiddleware = createMenuMiddleware(6)

type SlashMenuProps = {
  hostItems: SlashMenuItem[]
  block: EditorBlock
  itemId: string | null
  menuId: string
  activeIndex: number
  anchorRect: SlashMenuAnchorRect | null
  editorRef: RefObject<HTMLDivElement | null>
  onActivate: (index: number) => void
  onSelect: (item: SlashMenuItem) => void
}

export const SlashMenu = ({
  hostItems,
  block,
  itemId,
  menuId,
  activeIndex,
  anchorRect,
  editorRef,
  onActivate,
  onSelect,
}: SlashMenuProps) => {
  const menuMotionRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'top-left',
  })
  const virtualReference = useMemo<VirtualElement>(
    () => ({
      contextElement:
        findSlashBlockElement(editorRef.current, block.id) ?? undefined,
      getBoundingClientRect: () => {
        const rect =
          measureSlashAnchorRect(editorRef.current, block.id, itemId) ??
          anchorRect
        return toClientRectObject(rect)
      },
    }),
    // 斜杠提交后块对象更新，重建虚拟锚点让浮层按字符位置重新测量。
    [anchorRect, block, editorRef, itemId],
  )
  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: slashMenuMiddleware,
    whileElementsMounted: autoUpdate,
    elements: { reference: virtualReference },
  })

  return (
    <div
      ref={(element) => {
        menuMotionRef.current = element
        refs.setFloating(element)
      }}
      aria-label={text.slashMenu.label}
      className="block-editor__slash-menu"
      id={menuId}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      role="listbox"
      style={floatingStyles}
    >
      {slashMenuGroups.map((group) => (
        <div
          key={group.key}
          aria-label={group.label}
          className="block-editor__slash-group"
          role="group"
        >
          <div className="block-editor__slash-group-title" aria-hidden="true">
            {group.label}
          </div>
          <div className="block-editor__slash-grid">
            {(group.key === 'content' ? [...group.items, ...hostItems] : group.items).map((item) => {
              const Icon = item.icon
              const selected = 'choice' in item && sameChoice(block, item.choice)
              const active = item.index === activeIndex
              return (
                <div
                  key={item.key}
                  aria-selected={selected}
                  className={`block-editor__slash-option${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}`}
                  data-slash-index={item.index}
                  id={`${menuId}-option-${item.index}`}
                  onClick={() => onSelect(item)}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                  }}
                  onMouseEnter={() => onActivate(item.index)}
                  onPointerDown={(event) => event.stopPropagation()}
                  role="option"
                  tabIndex={-1}
                >
                  <Icon aria-hidden="true" />
                  <span className="block-editor__slash-option-label">
                    {item.label}
                  </span>
                  {selected ? (
                    <Check
                      aria-hidden="true"
                      className="block-editor__slash-check"
                    />
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
