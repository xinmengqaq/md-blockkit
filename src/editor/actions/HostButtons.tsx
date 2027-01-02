import type { EditorActionMenu } from '../api/types'
import type { HostItem } from './hostActions'

export const HostButtons = ({
  items,
  menu,
}: {
  items: HostItem[]
  menu: EditorActionMenu
}) => {
  const context = menu === 'context'
  return items.map(({ id, label, run }) => (
    <button
      key={id}
      className={
        context ? 'block-editor__menu-item' : 'block-editor__host-action'
      }
      role={context ? 'menuitem' : undefined}
      type="button"
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {label}
    </button>
  ))
}
