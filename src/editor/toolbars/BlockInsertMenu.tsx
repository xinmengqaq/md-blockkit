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

type BlockInsertMenuProps = {
  disabled: boolean
  placement?: 'before' | 'after'
  onSelect: (choice: BlockTypeChoice) => void
  onClose: () => void
}

const menuItems = [
  { label: '段落', type: 'paragraph', icon: Pilcrow },
  { label: '一级标题', type: 'heading', level: 1, icon: Heading1 },
  { label: '二级标题', type: 'heading', level: 2, icon: Heading2 },
  { label: '三级标题', type: 'heading', level: 3, icon: Heading3 },
  { label: '引用', type: 'quote', icon: Quote },
  { label: '无序列表', type: 'unordered-list', icon: List },
  { label: '有序列表', type: 'ordered-list', icon: ListOrdered },
  { label: '任务列表', type: 'task-list', icon: ListChecks },
  { label: '代码块', type: 'code', icon: Code2 },
  { label: '上传图片', type: 'image', icon: Image },
  { label: '表格', type: 'table', icon: Table },
  { label: '分割线', type: 'divider', icon: Minus },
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
