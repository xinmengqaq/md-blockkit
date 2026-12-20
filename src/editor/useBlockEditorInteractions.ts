import { useCallback, useMemo } from 'react'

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
  type ImagePasteHandlers,
} from './interactions/usePasteBlocks'
import { createEditorKeyboardHandlers } from './interactions/useEditorKeyboard'
import { useEditorContextMenus } from './interactions/useEditorContextMenus'
import { useFloatingUiDismiss } from './interactions/useFloatingUiDismiss'
import { useSelectionClipboard } from './interactions/useSelectionClipboard'
import type { EditorImageUpload } from './interactions/useEditorImageUpload'
import type { EditorKeymap } from './keymap/resolve'
import type { BlockEditorModel } from './useBlockEditorModel'

type BlockEditorInteractionOptions = ImagePasteHandlers & {
  keymap: EditorKeymap
  onRequestLink?: import('./types').DocumentEditorProps['onRequestLink']
  imageUpload?: EditorImageUpload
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
  const { blockKeyDown, editorKeyDown, editorKeyDownCapture } =
    createEditorKeyboardHandlers(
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
              model.shortcutDrawerOpen,
          ),
        isContextMenuOpen: contextMenus.isContextMenuOpen,
        dismiss: dismissFloatingUi,
      },
    )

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
    contextMenu: contextMenus.contextMenu,
    isContextMenuOpen: contextMenus.isContextMenuOpen,
    dismissContextMenu: contextMenus.dismissContextMenu,
    handleContextMenu: contextMenus.handleContextMenu,
    dismissFloatingUi,
    dispatchAction,
    getFrequentBlockActions,
    usageStore: usage.usageStore,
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
