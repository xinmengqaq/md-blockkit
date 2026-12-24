import { useEffect } from 'react'

import { findSlashEditable } from '../interactions/slashMenuDom'
import type { BlockEditorModel } from '../useBlockEditorModel'

export const useSlashMenuAria = (model: BlockEditorModel) => {
  const slashMenu = model.slashMenu
  const activeIndex = slashMenu?.activeIndex ?? 0
  const menuId = model.slashMenuId

  useEffect(() => {
    if (!slashMenu) return
    const editable = findSlashEditable(
      model.editorRef.current,
      slashMenu.blockId,
      slashMenu.itemId,
    )
    if (!editable) return
    editable.setAttribute('aria-controls', menuId)
    editable.setAttribute('aria-expanded', 'true')
    editable.setAttribute(
      'aria-activedescendant',
      `${menuId}-option-${activeIndex}`,
    )
    return () => {
      editable.removeAttribute('aria-controls')
      editable.removeAttribute('aria-expanded')
      editable.removeAttribute('aria-activedescendant')
    }
  }, [activeIndex, menuId, model.editorRef, slashMenu])
}
