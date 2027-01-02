import type { HostItem } from '../actions/hostActions'
import { Box } from 'lucide-react'
import type { EditorExtension } from '../types'
import { insertSpecs } from '../actions/definitions'
import { insertActionId } from '../actions/ids'
import { useEffect, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import type { BlockTypeChoice } from '@/model/types'

type BlockInsertMenuProps = {
  hostItems: HostItem[]
  extensions?: readonly EditorExtension[]
  onInsertExtension: (extension: EditorExtension) => void
  disabled: boolean
  placement?: 'before' | 'after'
  onSelect: (choice: BlockTypeChoice) => void
  onClose: () => void
}

const nativeItems = insertSpecs.map(({ choice, icon, menuLabel }) => ({
  ...choice,
  icon,
  id: insertActionId(choice),
  label: menuLabel,
}))

export const BlockInsertMenu = ({
  disabled,
  extensions,
  hostItems,
  onInsertExtension,
  placement = 'after',
  onSelect,
  onClose,
}: BlockInsertMenuProps) => {
  const menuItems = [
    ...nativeItems,
    ...(extensions ?? [])
      .filter((item) => !item.hideFromMenu)
      .map((extension) => ({
        id: `extension:${extension.name}`,
        label: extension.label,
        extension,
      })),
    ...hostItems,
  ]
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
        const Icon = 'icon' in item ? item.icon : Box
        return (
          <button
            key={item.id}
            className={index === activeIndex ? 'is-active' : undefined}
            disabled={disabled}
            onFocus={() => setActiveIndex(index)}
            onClick={() =>
              'run' in item ? item.run() : 'extension' in item
                ? onInsertExtension(item.extension)
                : onSelect({ type: item.type, level: item.level })
            }
            role="menuitem"
            type="button"
          >
            {'extension' in item && item.extension.icon ? (
              item.extension.icon
            ) : (
              <Icon aria-hidden="true" />
            )}
            <span>{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
