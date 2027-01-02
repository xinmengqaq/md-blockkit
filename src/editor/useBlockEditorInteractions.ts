import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type FormEvent as ReactFormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { prefetchEditorFeature } from '@/lazy/features'
import { createParagraphBlock, isBlockEmpty } from '@/model/blockModel'
import { resetBlockToChoice } from '@/model/commands'
import type { EditorBlock } from '@/model/types'
import {
  actionDefinitions,
  isActionAvailable,
} from './actions/definitions'
import { createActionDispatcher } from './actions/dispatch'
import { rankActionIds, ACTION_USAGE_FREQUENT_LIMIT } from './actions/usage'
import { useActionUsage } from './actions/useActionUsage'
import type {
  ActionContext,
  ActionDefinition,
  ActionDispatch,
  ActionDispatchInput,
} from './actions/types'
import { getMarkdownBlockShortcut } from './interactions/keyboard'
import {
  createPasteBlocksHandler,
  pastePlainAtCaret,
  type ImagePasteHandlers,
} from './interactions/usePasteBlocks'
import { createEditorKeyboardHandlers } from './interactions/useEditorKeyboard'
import { useEditorContextMenus } from './interactions/useEditorContextMenus'
import { useFloatingUiDismiss } from './interactions/useFloatingUiDismiss'
import { useSelectionClipboard } from './interactions/useSelectionClipboard'
import type { EditorImageUpload } from './interactions/useEditorImageUpload'
import type { EditorKeymap } from './keymap/resolve'
import { Box } from 'lucide-react'
import { createHostActions } from './actions/hostActions'
import type { DocumentEditorHandle, EditorAction } from './api/types'
import { slashMenuItems as nativeSlashItems } from './actions/slashMenuItems'
import type { SlashMenuItem } from './actions/slashMenuItems'
import type { SlashMenuState } from './interactions/slashMenuTypes'
import type { BlockEditorModel } from './useBlockEditorModel'
import {
  SLASH_MENU_HISTORY_MERGE_WINDOW_MS,
  clearSlashFromBlock,
  isSlashOnlyBlock,
  isSlashOnlyEditable,
  measureSlashMenuAnchor,
  resolveSlashTriggerTarget,
} from './interactions/slashMenu'

type BlockEditorInteractionOptions = ImagePasteHandlers & {
  editor: DocumentEditorHandle
  actions?: readonly EditorAction[]
  keymap: EditorKeymap
  onRequestLink?: import('./types').DocumentEditorProps['onRequestLink']
  imageUpload?: EditorImageUpload
  showSlashMenu?: boolean
}

export const useBlockEditorInteractions = (
  model: BlockEditorModel,
  readOnly: boolean,
  disabled: boolean,
  legacyPaste: boolean,
  legacyImageFlow: boolean,
  onSaveShortcut: (() => void) | undefined,
  options: BlockEditorInteractionOptions,
) => {
  const { keymap } = options
  const showSlashMenu = options.showSlashMenu ?? false
  const showSlashMenuRef = useRef(showSlashMenu)
  showSlashMenuRef.current = showSlashMenu
  const composingRef = useRef(false)
  const usage = useActionUsage()
  const dispatcher = useMemo(
    () => createActionDispatcher(usage.observer),
    [usage.observer],
  )
  const imageUpload = options.imageUpload
  const openImageInsert = useCallback(
    (target?: Parameters<EditorImageUpload['openInsert']>[0], origin?: Parameters<EditorImageUpload['openInsert']>[1]) => {
      if (!imageUpload) return Promise.resolve(false)
      return new Promise<boolean>((resolve) => {
        imageUpload.openInsert(target, origin, resolve)
      })
    },
    [imageUpload],
  )
  const buildActionContext = useCallback(
    (input: ActionDispatchInput = {}): ActionContext => ({
      model,
      readOnly,
      disabled,
      scope: input.scope ?? 'block',
      blockId: input.blockId ?? null,
      selectedBlockIds: input.selectedBlockIds ?? model.selectedBlockIds,
      insertionTarget: input.insertionTarget,
      insertionOrigin: input.insertionOrigin,
      fromInsertMenu: input.fromInsertMenu,
      openImageInsert,
    }),
    [disabled, model, openImageInsert, readOnly],
  )
  const dispatchAction: ActionDispatch = useCallback(
    (actionId, input) =>
      dispatcher.dispatch(actionId, buildActionContext(input)),
    [buildActionContext, dispatcher],
  )
  const getFrequentBlockActions = useCallback(
    (blockId: string): ActionDefinition[] => {
      const context = buildActionContext({
        scope: 'block',
        blockId,
        selectedBlockIds: [blockId],
      })
      const candidates = actionDefinitions.filter(
        (definition) =>
          definition.frequent && isActionAvailable(definition.id, context),
      )
      const rankedIds = rankActionIds(
        usage.usageStore,
        candidates.map((definition) => definition.id),
        Date.now(),
        ACTION_USAGE_FREQUENT_LIMIT,
      )
      const byId = new Map(
        candidates.map((definition) => [definition.id, definition]),
      )
      return rankedIds
        .map((id) => byId.get(id))
        .filter((definition): definition is ActionDefinition =>
          Boolean(definition),
        )
    },
    [buildActionContext, usage.usageStore],
  )

  const selectionClipboard = useSelectionClipboard(model, readOnly, disabled)
  const contextMenus = useEditorContextMenus({
    onRequestLink: options.onRequestLink,
    model,
    readOnly,
    disabled,
    copySelectedBlocks: selectionClipboard.copySelectedBlocks,
    cutSelectedBlocks: selectionClipboard.cutSelectedBlocks,
  })
  const dismissFloatingUi = useFloatingUiDismiss(
    model,
    contextMenus.contextMenu,
    contextMenus.contextMenuRef,
    contextMenus.dismissContextMenu,
    keymap,
  )

  const hostActions = createHostActions(
    options.editor, readOnly || disabled ? undefined : options.actions,
    () => dismissFloatingUi(),
  )
  const hostSlashItems = model.slashMenu
    ? hostActions('slash', [model.slashMenu.blockId], 'replace').map((action, index) => ({
        key: action.id, label: action.label, icon: Box, group: 'content' as const,
        index: nativeSlashItems.length + index, run: action.run,
      }))
    : []
  const slashMenuItems = [...nativeSlashItems, ...hostSlashItems]

  const prefetchSlashMenuItem = (item: SlashMenuItem) => {
    if ('run' in item) return
    if (item.choice.type === 'code') {
      prefetchEditorFeature('code-block')
    } else if (item.choice.type === 'table') {
      prefetchEditorFeature('table-block')
    } else if (item.choice.type === 'image') {
      prefetchEditorFeature('image-block')
      prefetchEditorFeature('image-upload')
    }
  }

  const activateSlashMenuItem = (index: number) => {
    const item = slashMenuItems[index]
    if (!item) return
    model.setSlashMenuActiveIndex(index)
    prefetchSlashMenuItem(item)
  }

  const focusSlashMenuTarget = (state: SlashMenuState) => {
    if (state.itemId) {
      model.focusBlock(state.blockId, {
        offset: 0,
        itemId: state.itemId,
      })
      return
    }
    model.focusBlock(state.blockId, 'start')
  }

  const selectSlashMenuItem = (item: SlashMenuItem): boolean => {
    if (readOnly || disabled) {
      model.closeSlashMenu()
      return false
    }
    const state: SlashMenuState | null = model.slashMenuRef.current
    if (!state) return false
    const currentBlocks = model.blocksRef.current
    const source = currentBlocks.find((block) => block.id === state.blockId)
    if (!source) {
      model.closeSlashMenu()
      return false
    }
    if ('run' in item) {
      if (!isSlashOnlyBlock(source, state.itemId)) return false
      item.run()
      return true
    }
    model.closeSlashMenu()

    if (item.choice.type === 'image') {
      const cleared = clearSlashFromBlock(
        currentBlocks,
        state.blockId,
        state.itemId,
      )
      if (cleared === currentBlocks) return false
      const origin = model.captureFocusPosition()
      model.commit(cleared, {
        historyKey: state.historyKey,
        mergeWindowMs: SLASH_MENU_HISTORY_MERGE_WINDOW_MS,
      })
      if (!imageUpload) {
        model.breakHistoryGroup()
        focusSlashMenuTarget(state)
        return true
      }
      const upload = imageUpload
      upload.openInsert(
        undefined,
        origin,
        (success) => {
          if (success) return
          model.breakHistoryGroup()
          const block = model.blocksRef.current.find(
            (current) => current.id === state.blockId,
          )
          if (block && isBlockEmpty(block)) {
            focusSlashMenuTarget(state)
          }
        },
        {
          placementTarget: { kind: 'empty-block', blockId: state.blockId },
          history: {
            historyKey: state.historyKey,
            mergeWindowMs: SLASH_MENU_HISTORY_MERGE_WINDOW_MS,
          },
        },
      )
      return true
    }

    let next: EditorBlock[] = resetBlockToChoice(
      currentBlocks,
      state.blockId,
      item.choice,
    )
    if (next === currentBlocks) return false
    let focusBlockId = state.blockId
    if (item.choice.type === 'divider') {
      const index = next.findIndex((block) => block.id === state.blockId)
      const after = next[index + 1]
      if (!after || after.type === 'image' || after.type === 'extension' || after.type === 'divider') {
        const paragraph = createParagraphBlock()
        next = [
          ...next.slice(0, index + 1),
          paragraph,
          ...next.slice(index + 1),
        ]
        focusBlockId = paragraph.id
      } else {
        focusBlockId = after.id
      }
    }
    model.commit(next, {
      historyKey: state.historyKey,
      mergeWindowMs: SLASH_MENU_HISTORY_MERGE_WINDOW_MS,
    })
    model.breakHistoryGroup()
    model.focusBlock(focusBlockId, 'start')
    return true
  }

  const handleInputCapture = (event: ReactFormEvent<HTMLDivElement>) => {
    if (readOnly || disabled) return
    if (model.slashMenuRef.current) {
      model.closeSlashMenu()
      return
    }
    if (!showSlashMenuRef.current) return
    if (composingRef.current) return
    if (model.moveState) return
    const native = event.nativeEvent as InputEvent
    if (
      native.isComposing ||
      native.inputType !== 'insertText' ||
      native.data !== '/'
    ) {
      return
    }
    const editor = model.editorRef.current
    const target = resolveSlashTriggerTarget(
      editor,
      event.target,
      model.blocksRef.current,
    )
    if (!target || !isSlashOnlyEditable(target.editable)) return
    const anchorRect = measureSlashMenuAnchor(
      editor,
      target.blockId,
      target.itemId,
      target.editable,
    )
    model.setToolbarBlockId(null)
    model.closeInsertMenu(false)
    model.setShortcutDrawerOpen(false)
    if (model.selectedBlockIds.length > 0) model.clearBlockSelection()
    contextMenus.dismissContextMenu({ keepSelection: true })
    model.openSlashMenu({
      blockId: target.blockId,
      itemId: target.itemId,
      historyKey: target.historyKey,
      anchorRect,
      openedContentRevision: model.getContentRevision(),
    })
  }

  const handleCompositionStartCapture = () => {
    composingRef.current = true
    if (model.slashMenuRef.current) model.closeSlashMenu()
  }

  const handleCompositionEndCapture = () => {
    composingRef.current = false
  }

  const handleSlashMenuKeyDown = (
    event: ReactKeyboardEvent<HTMLElement>,
  ): boolean => {
    if (event.defaultPrevented) return false
    const state = model.slashMenuRef.current
    if (!state) return false
    if (readOnly || disabled) {
      model.closeSlashMenu()
      return false
    }
    if (isComposingKeyboardEvent(event.nativeEvent)) return false
    const close = () => model.closeSlashMenu()
    if (
      event.key === 'Escape' ||
      keymap.matches('editor:close-overlay', event)
    ) {
      event.preventDefault()
      event.stopPropagation()
      close()
      return true
    }
    const noCommandModifiers =
      !event.ctrlKey && !event.metaKey && !event.altKey
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!noCommandModifiers || event.shiftKey) {
        close()
        return false
      }
      event.preventDefault()
      event.stopPropagation()
      const count = slashMenuItems.length
      const direction = event.key === 'ArrowDown' ? 1 : -1
      activateSlashMenuItem(
        (state.activeIndex + direction + count) % count,
      )
      return true
    }
    if (event.key === 'Home' || event.key === 'End') {
      if (!noCommandModifiers || event.shiftKey) {
        close()
        return false
      }
      event.preventDefault()
      event.stopPropagation()
      activateSlashMenuItem(
        event.key === 'Home' ? 0 : slashMenuItems.length - 1,
      )
      return true
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      if (!noCommandModifiers) {
        close()
        return false
      }
      event.preventDefault()
      event.stopPropagation()
      const item = slashMenuItems[state.activeIndex]
      if (item) selectSlashMenuItem(item)
      else close()
      return true
    }
    if (
      event.key === 'Backspace' ||
      event.key === 'Delete' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight'
    ) {
      close()
      return false
    }
    if (
      event.key === ' ' ||
      event.key === 'Space' ||
      event.key === 'Spacebar'
    ) {
      close()
      return false
    }
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      close()
      return false
    }
    return false
  }

  const {
    blockKeyDown,
    editorKeyDown,
    editorKeyDownCapture: baseEditorKeyDownCapture,
  } = createEditorKeyboardHandlers(
    model,
    readOnly,
    disabled,
    contextMenus.textSelectionRef,
    contextMenus.runTextCommand,
    contextMenus.setTextLink,
    keymap,
    onSaveShortcut,
    dispatchAction,
    {
      isOpen: () =>
        Boolean(
          contextMenus.isContextMenuOpen() ||
            model.toolbarBlockId ||
            model.insertMenu ||
            model.shortcutDrawerOpen ||
            model.slashMenu,
        ),
      isContextMenuOpen: contextMenus.isContextMenuOpen,
      dismiss: dismissFloatingUi,
    },
  )

  const editorKeyDownCapture = (
    event: ReactKeyboardEvent<HTMLElement>,
  ) => {
    if (event.defaultPrevented) return
    if (handleSlashMenuKeyDown(event)) return
    baseEditorKeyDownCapture(event)
  }

  const closeSlashMenu = model.closeSlashMenu
  const slashMenuOpen = Boolean(model.slashMenu)
  const toolbarBlockId = model.toolbarBlockId
  const insertMenuOpen = model.insertMenu
  const shortcutDrawerOpen = model.shortcutDrawerOpen
  const contextMenuOpen = contextMenus.contextMenu

  useEffect(() => {
    if (!showSlashMenu) closeSlashMenu()
  }, [closeSlashMenu, showSlashMenu])

  useEffect(() => {
    if (!slashMenuOpen) return
    if (
      contextMenuOpen ||
      toolbarBlockId ||
      insertMenuOpen ||
      shortcutDrawerOpen
    ) {
      closeSlashMenu()
    }
  }, [
    closeSlashMenu,
    contextMenuOpen,
    insertMenuOpen,
    shortcutDrawerOpen,
    slashMenuOpen,
    toolbarBlockId,
  ])

  // 输入层识别 Markdown 快捷语法，文档层只接收转换目标
  const applyMarkdownShortcut = (
    blockId: string,
    text: string,
    targetModel: Pick<BlockEditorModel, 'convertBlock'> = model,
  ) => {
    if (readOnly || disabled) return false
    const choice = getMarkdownBlockShortcut(text)
    if (!choice) return false
    targetModel.convertBlock(blockId, choice, { resetContent: true })
    return true
  }

  return {
    keymap,
    hostActions,
    hostSlashItems,
    editor: options.editor,
    contextMenu: contextMenus.contextMenu,
    isContextMenuOpen: contextMenus.isContextMenuOpen,
    dismissContextMenu: contextMenus.dismissContextMenu,
    handleContextMenu: contextMenus.handleContextMenu,
    dismissFloatingUi,
    selectSlashMenuItem,
    activateSlashMenuItem,
    handleInputCapture,
    handleCompositionStartCapture,
    handleCompositionEndCapture,
    dispatchAction,
    getFrequentBlockActions,
    usageStore: usage.usageStore,
    pastePlainAtCaret: (target: HTMLElement) => pastePlainAtCaret(model, target),
    pasteBlocks: createPasteBlocksHandler(
      model,
      readOnly,
      disabled,
      legacyPaste,
      legacyImageFlow,
      {
        pasteImages: options.pasteImages,
        onImagePasteRejected: options.onImagePasteRejected,
      },
    ),
    applyMarkdownShortcut,
    copySelectedBlocks: selectionClipboard.copySelectedBlocks,
    cutSelectedBlocks: selectionClipboard.cutSelectedBlocks,
    selectionClipboardStatus: selectionClipboard.selectionClipboardStatus,
    pasteBlocksFromClipboard: contextMenus.pasteBlocksFromClipboard,
    toggleTextFormat: contextMenus.toggleTextFormat,
    clearTextFormatting: contextMenus.clearTextFormatting,
    setTextLink: contextMenus.setTextLink,
    removeTextLink: contextMenus.removeTextLink,
    setTextStyle: contextMenus.setTextStyle,
    copyTextSelection: contextMenus.copyTextSelection,
    cutTextSelection: contextMenus.cutTextSelection,
    pasteTextSelection: contextMenus.pasteTextSelection,
    blockKeyDown,
    editorKeyDown,
    editorKeyDownCapture,
  }
}

export type BlockEditorInteractions = ReturnType<
  typeof useBlockEditorInteractions
>
