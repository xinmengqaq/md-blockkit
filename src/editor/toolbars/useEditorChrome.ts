import { useCallback, useRef, useState } from 'react'

import type { InsertionTarget } from '@/model/types'

export const useEditorChrome = () => {
  const [insertMenu, setInsertMenu] = useState<InsertionTarget | null>(null)
  const [toolbarBlockId, setToolbarBlockId] = useState<string | null>(null)
  const [shortcutDrawerOpen, setShortcutDrawerOpen] = useState(false)
  const lastFocusedBlockIdRef = useRef<string | null>(null)

  const resetChrome = useCallback(() => {
    setInsertMenu(null)
    setToolbarBlockId(null)
  }, [])

  return {
    insertMenu,
    setInsertMenu,
    toolbarBlockId,
    setToolbarBlockId,
    shortcutDrawerOpen,
    setShortcutDrawerOpen,
    lastFocusedBlockIdRef,
    resetChrome,
  }
}

export type EditorChrome = ReturnType<typeof useEditorChrome>
