import { useCallback } from 'react'

import { isBlockEmpty } from '@/model/blockModel'
import { useBlockMutations } from './document/useBlockMutations'
import {
  useDocumentSession,
  useExternalDocumentValue,
} from './document/useDocumentSession'
import { useBlockFocus } from './selection/useBlockFocus'
import { useEditorChrome } from './toolbars/useEditorChrome'
import { useMultiBlockSelection } from './selection/useMultiBlockSelection'

export const useBlockEditorModel = (
  value: string,
  onChange: (value: string) => void,
  disabled = false,
) => {
  const session = useDocumentSession(value, onChange, disabled)
  const chrome = useEditorChrome()
  const focus = useBlockFocus()
  const selection = useMultiBlockSelection(session, focus.focusBlock)
  const mutations = useBlockMutations({
    blocksRef: session.blocksRef,
    commit: session.commit,
    focusBlock: focus.focusBlock,
    insertAfterId: chrome.insertAfterId,
    setInsertAfterId: chrome.setInsertAfterId,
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
    insertAfterId: chrome.insertAfterId,
    setInsertAfterId: chrome.setInsertAfterId,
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
    ...mutations,
  }
}

export type BlockEditorModel = ReturnType<typeof useBlockEditorModel>

export const isEmptyEditorBlock = isBlockEmpty
