import { useCallback, useId, useRef, useState } from 'react'

import type { InsertionTarget } from '@/model/types'
import type { SlashMenuState } from '../interactions/slashMenuTypes'

export const useEditorChrome = () => {
  const [insertMenu, setInsertMenu] = useState<InsertionTarget | null>(null)
  const [toolbarBlockId, setToolbarBlockId] = useState<string | null>(null)
  const [shortcutDrawerOpen, setShortcutDrawerOpen] = useState(false)
  const [slashMenu, setSlashMenuState] = useState<SlashMenuState | null>(null)
  const slashMenuRef = useRef<SlashMenuState | null>(null)
  const slashMenuId = useId()
  const lastFocusedBlockIdRef = useRef<string | null>(null)

  const setSlashMenu = useCallback((next: SlashMenuState | null) => {
    slashMenuRef.current = next
    setSlashMenuState(next)
  }, [])

  const openSlashMenu = useCallback(
    (state: Omit<SlashMenuState, 'activeIndex'>) => {
      setSlashMenu({ ...state, activeIndex: 0 })
    },
    [setSlashMenu],
  )

  const closeSlashMenu = useCallback(() => {
    if (!slashMenuRef.current) return false
    setSlashMenu(null)
    return true
  }, [setSlashMenu])

  const setSlashMenuActiveIndex = useCallback(
    (index: number) => {
      const current = slashMenuRef.current
      if (!current || !Number.isInteger(index) || index < 0) return
      if (current.activeIndex === index) return
      setSlashMenu({ ...current, activeIndex: index })
    },
    [setSlashMenu],
  )

  const resetChrome = useCallback(() => {
    setInsertMenu(null)
    setToolbarBlockId(null)
    closeSlashMenu()
  }, [closeSlashMenu])

  return {
    insertMenu,
    setInsertMenu,
    toolbarBlockId,
    setToolbarBlockId,
    shortcutDrawerOpen,
    setShortcutDrawerOpen,
    slashMenu,
    slashMenuRef,
    slashMenuId,
    openSlashMenu,
    closeSlashMenu,
    setSlashMenuActiveIndex,
    lastFocusedBlockIdRef,
    resetChrome,
  }
}

export type EditorChrome = ReturnType<typeof useEditorChrome>
