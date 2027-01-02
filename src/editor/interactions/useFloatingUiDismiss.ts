import { isHostContent } from '../hostContent'
import { type MutableRefObject, useCallback, useEffect } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import type { EditorKeymap } from '../keymap/resolve'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type {
  DismissContextMenuOptions,
  EditorContextMenuState,
} from './useEditorContextMenus'

const floatingUiInteractiveSelector = [
  '.block-editor__context-menu',
  '.block-editor__block-toolbar',
  '.block-editor__block-menu',
  '.block-editor__block-submenu',
  '.block-editor__insert-menu',
  '.block-editor__slash-menu',
  '.block-editor__shortcut-drawer',
  '.block-editor__table-menu',
  '.block-editor__image-toolbar',
  '.block-editor__block-handle',
  '.block-editor__insert-button',
  '.block-editor__utility-bar',
].join(', ')

export const useFloatingUiDismiss = (
  model: BlockEditorModel,
  contextMenu: EditorContextMenuState | null,
  contextMenuRef: MutableRefObject<EditorContextMenuState | null>,
  dismissContextMenu: (options?: DismissContextMenuOptions) => void,
  keymap: EditorKeymap,
) => {
  const dismissFloatingUi = useCallback(
    (options?: { restoreFocus?: boolean }) => {
      if (contextMenuRef.current) {
        if (options?.restoreFocus) {
          dismissContextMenu({ keepSelection: true, restoreFocus: true })
        } else {
          dismissContextMenu()
        }
      }
      model.setToolbarBlockId(null)
      model.closeInsertMenu(false)
      model.setShortcutDrawerOpen(false)
      model.closeSlashMenu()
    },
    [contextMenuRef, dismissContextMenu, model],
  )

  useEffect(() => {
    const hasOpenFloatingUi = Boolean(
      contextMenu ||
        model.toolbarBlockId ||
        model.insertMenu ||
        model.shortcutDrawerOpen ||
        model.slashMenu,
    )
    if (!hasOpenFloatingUi) return
    const closeOnPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest(floatingUiInteractiveSelector)) return
      if (event.button === 2 && target.closest('.block-editor')) return
      dismissFloatingUi()
    }
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (
        isHostContent(event.target) ||
        event.defaultPrevented ||
        !keymap.matches('editor:close-overlay', event) ||
        isComposingKeyboardEvent(event)
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      dismissFloatingUi({ restoreFocus: true })
    }
    document.addEventListener('pointerdown', closeOnPointerDown, true)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown, true)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [dismissFloatingUi, keymap, model, contextMenu])

  return dismissFloatingUi
}
