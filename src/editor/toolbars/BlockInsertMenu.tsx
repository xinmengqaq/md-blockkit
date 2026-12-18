import { insertSpecs } from '../actions/definitions'
import { insertActionId } from '../actions/ids'
import { useEffect, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import type { BlockTypeChoice } from '@/model/types'

type BlockInsertMenuProps = {
  disabled: boolean
  placement?: 'before' | 'after'
  onSelect: (choice: BlockTypeChoice) => void
  onClose: () => void
}

const menuItems = insertSpecs.map(({ choice, icon, menuLabel }) => ({
  ...choice, icon, id: insertActionId(choice), label: menuLabel,
}))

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
            key={item.id}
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
