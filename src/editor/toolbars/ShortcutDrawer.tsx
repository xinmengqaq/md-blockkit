import { X } from 'lucide-react'

import { useEnterMotion } from '@/motion'
import { text } from '@/text'
import type { EditorShortcutInfo } from '../api/types'

const keyLabels: Record<string, string> = {
  Mod: 'Ctrl',
  Ctrl: 'Ctrl',
  Meta: 'Meta',
  Alt: 'Alt',
  Shift: 'Shift',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
  Space: 'Space',
}

const formatShortcutKey = (key: string) =>
  key
    .split('+')
    .map((part) => keyLabels[part] ?? part)
    .join(' + ')

const formatShortcutKeys = (keys: readonly string[]) =>
  keys.map(formatShortcutKey).join(' / ')

const groupShortcuts = (shortcuts: readonly EditorShortcutInfo[]) => {
  const groups: Array<{ title: string; items: EditorShortcutInfo[] }> = []
  for (const shortcut of shortcuts) {
    if (!shortcut.showInMenu || shortcut.keys.length === 0) continue
    let group = groups.find((item) => item.title === shortcut.group)
    if (!group) {
      group = { title: shortcut.group, items: [] }
      groups.push(group)
    }
    group.items.push(shortcut)
  }
  return groups
}

export const ShortcutDrawer = ({
  shortcuts,
  onClose,
}: {
  shortcuts: readonly EditorShortcutInfo[]
  onClose: () => void
}) => {
  const drawerRef = useEnterMotion<HTMLElement>('drawer')
  const groups = groupShortcuts(shortcuts)
  return (
    <aside
      ref={drawerRef}
      aria-label={text.shortcuts.drawerTitle}
      aria-modal="false"
      className="block-editor__shortcut-drawer"
      role="dialog"
    >
      <header>
        <h2>{text.shortcuts.drawerTitle}</h2>
        <button aria-label={text.shortcuts.closeMenu} type="button" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="block-editor__shortcut-groups">
        {groups.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.items.map((item) => (
                <div key={item.id}>
                  <dt>{item.label}</dt>
                  <dd>
                    <kbd>{formatShortcutKeys(item.keys)}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </aside>
  )
}
