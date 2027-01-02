import type { ExtensionClipboard } from './interactions/clipboard'
import { useCallback, useRef } from 'react'

import type { DocumentEditorProps } from './types'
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
  host: Pick<
    DocumentEditorProps,
    'extensions' | 'renderBlock' | 'extensionEntries' | 'onExtensionChange'
  > = {},
) => {
  const session = useDocumentSession(
    value,
    onChange,
    disabled,
    host.extensionEntries,
    host.onExtensionChange,
  )
  const extensionClipboard = useRef<ExtensionClipboard | null>(null)
  const chrome = useEditorChrome()
  const focus = useBlockFocus()
  const selection = useMultiBlockSelection(session, focus.focusBlock)
  session.restoreSelectionRef.current = selection.restoreBlockSelection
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
      return Boolean(origin)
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
    clearBlockSelection: selection.clearBlockSelection,
    selectBlock: selection.selectBlock,
    insertMenu: chrome.insertMenu,
    closeInsertMenu,
  })

  session.afterEmitRef.current = (next) => {
    selection.pruneSelection(next.map((block) => block.id))
  }

  const applyExternalValue = useCallback(
    (nextValue: string) => {
      const parsed = session.applyExternalValue(nextValue)
      extensionClipboard.current = null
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
    extensionClipboard,
    extensions: host.extensions,
    renderBlock: host.renderBlock,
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
    slashMenu: chrome.slashMenu,
    slashMenuRef: chrome.slashMenuRef,
    slashMenuId: chrome.slashMenuId,
    openSlashMenu: chrome.openSlashMenu,
    closeSlashMenu: chrome.closeSlashMenu,
    setSlashMenuActiveIndex: chrome.setSlashMenuActiveIndex,
    selectedBlockIds: selection.selectedBlockIds,
    moveState: selection.moveState,
    selectBlock: selection.selectBlock,
    selectBlocks: selection.selectBlocks,
    clearBlockSelection: selection.clearBlockSelection,
    deleteSelectedBlocks: selection.deleteSelectedBlocks,
    duplicateBlocks: selection.duplicateBlocks,
    duplicateSelectedBlocks: selection.duplicateSelectedBlocks,
    beginMove: selection.beginMove,
    setMoveTarget: selection.setMoveTarget,
    moveTargetBy: selection.moveTargetBy,
    moveSelectedBlocksToBoundary: selection.moveSelectedBlocksToBoundary,
    confirmMove: selection.confirmMove,
    cancelMove: selection.cancelMove,
    convertSelectedBlocks: selection.convertSelectedBlocks,
    convertSelectedToParagraph: selection.convertSelectedToParagraph,
    formatSelected: selection.formatSelected,
    tailDraftId: session.tailDraftId,
    appendTailDraft: session.appendTailDraft,
    appendFillParagraphs: session.appendFillParagraphs,
    discardTailDraft: session.discardTailDraft,
    documentRevision: session.documentRevision,
    getHistorySnapshots: session.getHistorySnapshots,
    getDocumentRevision: session.getDocumentRevision,
    getContentRevision: session.getContentRevision,
    onContentChangeRef: session.onContentChangeRef,
    pendingExternalValueRef: session.pendingExternalValueRef,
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
