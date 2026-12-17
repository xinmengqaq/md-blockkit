import {
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Image,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import type { BlockType, BlockTypeChoice, HeadingLevel } from '@/model/types'
import { text } from '../text'

type BlockInsertMenuProps = {
  disabled: boolean
  placement?: 'before' | 'after'
  onSelect: (choice: BlockTypeChoice) => void
  onClose: () => void
}

const menuItems = [
  { label: text.insertMenu.paragraph, type: 'paragraph', icon: Pilcrow },
  { label: text.insertMenu.heading1, type: 'heading', level: 1, icon: Heading1 },
  { label: text.insertMenu.heading2, type: 'heading', level: 2, icon: Heading2 },
  { label: text.insertMenu.heading3, type: 'heading', level: 3, icon: Heading3 },
  { label: text.insertMenu.quote, type: 'quote', icon: Quote },
  { label: text.insertMenu.unorderedList, type: 'unordered-list', icon: List },
  { label: text.insertMenu.orderedList, type: 'ordered-list', icon: ListOrdered },
  { label: text.insertMenu.taskList, type: 'task-list', icon: ListChecks },
  { label: text.insertMenu.code, type: 'code', icon: Code2 },
  { label: text.insertMenu.image, type: 'image', icon: Image },
  { label: text.insertMenu.table, type: 'table', icon: Table },
  { label: text.insertMenu.divider, type: 'divider', icon: Minus },
] satisfies Array<{
  label: string
  type: BlockType
  level?: HeadingLevel
  icon: typeof Pilcrow
}>

export const BlockInsertMenu = ({
  disabled,
  placement = 'after',
  onSelect,
  onClose,
}: BlockInsertMenuProps) => {
  const [activeIndex, setActiveIndex] = useState(0)
  const menuRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: placement === 'before' ? 'bottom-left' : 'top-left',
  })

  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [menuRef])

  return (
    <div
      ref={menuRef}
      className={`block-editor__insert-menu block-editor__insert-menu--${placement}`}
      role="menu"
      onKeyDown={(event) => {
        if (isComposingKeyboardEvent(event.nativeEvent)) return
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const direction = event.key === 'ArrowDown' ? 1 : -1
          const next =
            (activeIndex + direction + menuItems.length) % menuItems.length
          setActiveIndex(next)
          const buttons =
            menuRef.current?.querySelectorAll<HTMLButtonElement>('button')
          buttons?.[next]?.focus()
        }
      }}
    >
      {menuItems.map((item, index) => {
        const Icon = item.icon
        return (
          <button
            key={`${item.type}-${item.level ?? ''}`}
            className={index === activeIndex ? 'is-active' : undefined}
            disabled={disabled}
            onFocus={() => setActiveIndex(index)}
            onClick={() => onSelect({ type: item.type, level: item.level })}
            role="menuitem"
            type="button"
          >
            <Icon aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
