import { useCallback, useRef } from 'react'

import { isBlockEmpty } from '@/model/blockModel'
import { useBlockMutations } from './document/useBlockMutations'
import {
  useDocumentSession,
  useExternalDocumentValue,
} from './document/useDocumentSession'
import {
  useBlockFocus,
  type BlockFocusSnapshot,
} from './selection/useBlockFocus'
import { useEditorChrome } from './toolbars/useEditorChrome'
import { useMultiBlockSelection } from './selection/useMultiBlockSelection'
import type { InsertionTarget } from '@/model/types'

export const useBlockEditorModel = (
  value: string,
  onChange: (value: string) => void,
  disabled = false,
) => {
  const session = useDocumentSession(value, onChange, disabled)
  const chrome = useEditorChrome()
  const focus = useBlockFocus()
  const selection = useMultiBlockSelection(session, focus.focusBlock)
  const insertOriginRef = useRef<BlockFocusSnapshot | null>(null)
  const { setInsertMenu } = chrome
  const { captureFocusPosition, restoreFocusPosition } = focus
  const openInsertMenu = useCallback(
    (target: InsertionTarget, origin?: BlockFocusSnapshot | null) => {
      insertOriginRef.current =
        origin === undefined ? captureFocusPosition() : origin
      setInsertMenu(target)
    },
    [captureFocusPosition, setInsertMenu],
  )
  const closeInsertMenu = useCallback(
    (restoreFocus = false) => {
      const origin = insertOriginRef.current
      insertOriginRef.current = null
      setInsertMenu(null)
      if (restoreFocus && origin) restoreFocusPosition(origin)
    },
    [restoreFocusPosition, setInsertMenu],
  )
  const takeInsertOrigin = useCallback(() => {
    const origin = insertOriginRef.current
    insertOriginRef.current = null
    return origin
  }, [])
  const mutations = useBlockMutations({
    blocksRef: session.blocksRef,
    commit: session.commit,
    focusBlock: focus.focusBlock,
    insertMenu: chrome.insertMenu,
    closeInsertMenu,
  })

  session.afterEmitRef.current = (next) => {
    selection.pruneSelection(next.map((block) => block.id))
  }

  const applyExternalValue = useCallback(
    (nextValue: string) => {
      const parsed = session.applyExternalValue(nextValue)
      chrome.resetChrome()
      selection.clearBlockSelection()
      return parsed
    },
    // session/chrome/selection are hook facades; methods above are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- listed methods are the used values
    [
      chrome.resetChrome,
      selection.clearBlockSelection,
      session.applyExternalValue,
    ],
  )

  const handleEditorFocusChange = useExternalDocumentValue({
    ...session,
    applyExternalValue,
  })

  return {
    blocks: session.blocks,
    blocksRef: session.blocksRef,
    editorRef: focus.editorRef,
    lastFocusedBlockIdRef: chrome.lastFocusedBlockIdRef,
    focusedRef: session.focusedRef,
    handleEditorFocusChange,
    insertMenu: chrome.insertMenu,
    openInsertMenu,
    closeInsertMenu,
    takeInsertOrigin,
    toolbarBlockId: chrome.toolbarBlockId,
    setToolbarBlockId: chrome.setToolbarBlockId,
    shortcutDrawerOpen: chrome.shortcutDrawerOpen,
    setShortcutDrawerOpen: chrome.setShortcutDrawerOpen,
    selectedBlockIds: selection.selectedBlockIds,
    selectBlock: selection.selectBlock,
    clearBlockSelection: selection.clearBlockSelection,
    deleteSelectedBlocks: selection.deleteSelectedBlocks,
    convertSelectedToParagraph: selection.convertSelectedToParagraph,
    formatSelected: selection.formatSelected,
    commit: session.commit,
    applyHistory: session.applyHistory,
    breakHistoryGroup: session.breakHistoryGroup,
    revertHistoryGroup: session.revertHistoryGroup,
    focusBlock: focus.focusBlock,
    captureFocusPosition,
    restoreFocusPosition,
    ...mutations,
  }
}

export type BlockEditorModel = ReturnType<typeof useBlockEditorModel>

export const isEmptyEditorBlock = isBlockEmpty
