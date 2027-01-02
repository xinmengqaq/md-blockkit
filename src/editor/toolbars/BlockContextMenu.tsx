import {
  autoUpdate,
  useFloating,
} from '@floating-ui/react-dom'
import {
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import { isBlockEmpty } from '@/model/blockModel'
import { canConvertSelectedBlocks } from '@/model/conversion'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { BlockContextMenuState } from '../interactions/useEditorContextMenus'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import { BlockMenuPanel } from './BlockMenuPanel'
import { blockTypeActions } from './blockTypeActions'
import {
  activateMenuButton,
  getFocusableMenuItems,
  moveMenuFocus,
} from './menuNavigation'
import {
  contextMenuMiddleware,
  submenuMiddleware,
} from './menuPositioning'
import {
  SelectionMenuPanel,
  type ContextSubmenuKey as SubmenuKey,
} from './SelectionMenuPanel'

type BlockContextMenuProps = {
  menu: BlockContextMenuState
  model: BlockEditorModel
  interactions: BlockEditorInteractions
  imageUpload: EditorImageUpload
}

export const BlockContextMenu = ({
  menu,
  model,
  interactions,
  imageUpload,
}: BlockContextMenuProps) => {
  const [submenu, setSubmenu] = useState<SubmenuKey | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const submenuRef = useRef<HTMLDivElement | null>(null)
  const submenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const menuMotionRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'top-left',
  })
  const submenuMotionRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'left',
    active: submenu !== null,
  })
  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: contextMenuMiddleware,
    whileElementsMounted: autoUpdate,
  })
  const submenuFloating = useFloating({
    open: submenu !== null,
    placement: 'right-start',
    strategy: 'fixed',
    transform: false,
    middleware: submenuMiddleware,
    whileElementsMounted: autoUpdate,
  })
  const reference = useMemo(
    () => ({
      contextElement: model.editorRef.current ?? undefined,
      getBoundingClientRect: () => ({
        x: menu.x,
        y: menu.y,
        left: menu.x,
        top: menu.y,
        width: 0,
        height: 0,
        right: menu.x,
        bottom: menu.y,
        toJSON: () => ({}),
      }),
    }),
    [menu.x, menu.y, model.editorRef],
  )
  const { dismissContextMenu, dispatchAction } = interactions

  useEffect(() => {
    refs.setReference(reference)
    return () => refs.setReference(null)
  }, [reference, refs])

  useEffect(() => {
    getFocusableMenuItems(menuRef.current)[0]?.focus()
    window.getSelection()?.removeAllRanges()
  }, [])

  useEffect(() => {
    if (!submenu) return
    getFocusableMenuItems(submenuRef.current)[0]?.focus()
    window.getSelection()?.removeAllRanges()
  }, [submenu])

  const block =
    menu.kind === 'block'
      ? model.blocks.find((item) => item.id === menu.blockId)
      : undefined
  const selectedIds =
    menu.kind === 'selection'
      ? model.selectedBlockIds
      : block
        ? [block.id]
        : []
  const selectedBlocks =
    menu.kind === 'selection'
      ? model.blocks.filter((item) => selectedIds.includes(item.id))
      : block
        ? [block]
        : []

  useEffect(() => {
    if (menu.kind === 'block' && !block) {
      dismissContextMenu({ keepSelection: true })
    }
    if (menu.kind === 'selection' && selectedBlocks.length === 0) {
      dismissContextMenu({ keepSelection: true })
    }
  }, [block, dismissContextMenu, menu.kind, selectedBlocks.length])

  const closeMenu = () => {
    submenuFloating.refs.setReference(null)
    setSubmenu(null)
    dismissContextMenu({ keepSelection: true })
  }

  const closeWithRestore = () => {
    submenuFloating.refs.setReference(null)
    setSubmenu(null)
    dismissContextMenu({ keepSelection: true, restoreFocus: true })
  }

  const closeSubmenu = (restoreFocus: boolean) => {
    const trigger = submenuTriggerRef.current
    setSubmenu(null)
    submenuFloating.refs.setReference(null)
    if (restoreFocus) trigger?.focus()
  }

  const openSubmenu = (key: SubmenuKey, trigger: HTMLButtonElement) => {
    submenuTriggerRef.current = trigger
    submenuFloating.refs.setReference(trigger)
    setSubmenu(key)
  }

  const toggleSubmenu = (key: SubmenuKey, trigger: HTMLButtonElement) => {
    if (submenu === key) closeSubmenu(true)
    else openSubmenu(key, trigger)
  }

  const handleMainKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (submenu) closeSubmenu(true)
      else closeWithRestore()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveMenuFocus(menuRef.current, event.key === 'ArrowDown' ? 1 : -1)
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      moveMenuFocus(
        menuRef.current,
        1,
        event.key === 'Home' ? 'first' : 'last',
      )
      return
    }
    if (event.key === 'ArrowRight') {
      const active = document.activeElement as HTMLElement | null
      const key = active?.dataset.submenuTrigger as SubmenuKey | undefined
      if (key && active instanceof HTMLButtonElement) {
        event.preventDefault()
        openSubmenu(key, active)
      }
      return
    }
    if (event.key === 'ArrowLeft' && submenu) {
      event.preventDefault()
      event.stopPropagation()
      closeSubmenu(true)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (activateMenuButton(menuRef.current, event.target)) {
        event.preventDefault()
      }
    }
  }

  const handleSubmenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault()
      event.stopPropagation()
      closeSubmenu(true)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      moveMenuFocus(submenuRef.current, event.key === 'ArrowDown' ? 1 : -1)
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      event.stopPropagation()
      moveMenuFocus(
        submenuRef.current,
        1,
        event.key === 'Home' ? 'first' : 'last',
      )
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      activateMenuButton(submenuRef.current, event.target)
    }
  }

  const runAction = (actionId: string) => {
    if (menu.kind === 'block' && block) {
      void dispatchAction(actionId, { scope: 'block', blockId: block.id })
    } else if (menu.kind === 'selection') {
      void dispatchAction(actionId, {
        scope: 'selection',
        selectedBlockIds: selectedIds,
      })
    }
    closeMenu()
  }

  const frequentActions =
    menu.kind === 'block' && block
      ? interactions.getFrequentBlockActions(block.id)
      : []
  const hasFrequentActions = frequentActions.length > 0

  const conversionOptions =
    menu.kind === 'selection'
      ? blockTypeActions
          .map((action) => ({
            action,
            support: canConvertSelectedBlocks(
              model.blocks,
              selectedIds,
              action.choice,
            ),
          }))
          .filter((item) => {
            if (!item.support.allowed) return false
            const choice = item.action.choice
            return selectedBlocks.some(
              (block) =>
                block.type !== choice.type ||
                (block.type === 'heading' && block.level !== choice.level),
            )
          })
      : []

  const setMenuElement = (element: HTMLDivElement | null) => {
    menuRef.current = element
    menuMotionRef.current = element
    refs.setFloating(element)
  }

  const setSubmenuElement = (element: HTMLDivElement | null) => {
    submenuRef.current = element
    submenuMotionRef.current = element
    submenuFloating.refs.setFloating(element)
  }

  if (menu.kind === 'block') {
    if (!block) return null
    const blockEmpty = isBlockEmpty(block)
    const disableCutCopy = blockEmpty
    const disableDelete = model.blocks.length === 1 && blockEmpty
    const showImagePlaceholderActions =
      block.type === 'image' && blockEmpty
    return (
      <BlockMenuPanel
        hostItems={interactions.hostActions('context', [block.id])}
        frequentActions={frequentActions}
        hasFrequentActions={hasFrequentActions}
        disableCutCopy={disableCutCopy}
        disableDelete={disableDelete}
        showImagePlaceholderActions={showImagePlaceholderActions}
        floatingStyles={floatingStyles}
        setMenuElement={setMenuElement}
        onKeyDown={handleMainKeyDown}
        onAction={runAction}
        onCut={() => {
          void interactions.cutSelectedBlocks()
          closeMenu()
        }}
        onCopy={() => {
          void interactions.copySelectedBlocks()
          closeMenu()
        }}
        onPaste={() => {
          const targetId = block.id
          closeMenu()
          void interactions.pasteBlocksFromClipboard(targetId)
        }}
        onDelete={() => {
          closeMenu()
          if (block.type === 'image') {
            imageUpload.setRemoveBlock(block)
          } else {
            model.deleteToolbarBlock(block.id)
          }
        }}
        onReplaceImage={() => {
          closeMenu()
          imageUpload.openReplace(block.id)
        }}
        onRemoveImage={() => {
          closeMenu()
          if (block.type === 'image') {
            imageUpload.setRemoveBlock(block)
          }
        }}
      />
    )
  }

  if (selectedBlocks.length === 0) return null

  const convertDisabled = conversionOptions.length === 0
  return (
    <SelectionMenuPanel
      hostItems={interactions.hostActions('context', selectedIds)}
      conversionOptions={conversionOptions}
      submenu={submenu}
      convertDisabled={convertDisabled}
      floatingStyles={floatingStyles}
      submenuFloatingStyles={submenuFloating.floatingStyles}
      setMenuElement={setMenuElement}
      setSubmenuElement={setSubmenuElement}
      onKeyDown={handleMainKeyDown}
      onSubmenuKeyDown={handleSubmenuKeyDown}
      onCut={() => {
        void interactions.cutSelectedBlocks()
        closeMenu()
      }}
      onCopy={() => {
        void interactions.copySelectedBlocks()
        closeMenu()
      }}
      onDuplicate={() => runAction('block:duplicate')}
      onMove={() => {
        closeMenu()
        model.beginMove()
      }}
      onToggleConvert={(trigger) => toggleSubmenu('convert', trigger)}
      onToggleFormat={(trigger) => toggleSubmenu('format', trigger)}
      onDelete={() => {
        closeMenu()
        model.deleteSelectedBlocks()
      }}
      onConvert={(actionId) => {
        void dispatchAction(actionId, {
          scope: 'selection',
          selectedBlockIds: selectedIds,
        })
        closeMenu()
      }}
      onFormat={(tag) => {
        model.formatSelected(tag)
        closeMenu()
      }}
    />
  )
}
