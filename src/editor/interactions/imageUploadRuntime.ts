import type {
  ImageUploadContext,
  ImageUploadRuntime,
} from './imageUploadShared'
import {
  applyInlineCrop,
  cancelInlineCrop,
  closeInlineCropModal,
  openInlineCropModal,
  reportInlineCropNaturalSize,
  resetInlineCrop,
  startInlineCrop,
  updateInlineCropRect,
  updateInlineCropState,
} from './imageUpload/inlineCrop'
import {
  applyLegacyCrop,
  cancelLegacyGif,
  closeLegacyCropModal,
  confirmLegacyGif,
  reportLegacyCropNaturalSize,
  startLegacyPick,
  startLegacyRecrop,
  updateLegacyCropState,
} from './imageUpload/legacyFlow'
import { runOperation } from './imageUpload/operations'
import {
  defaultAnchorForTarget,
  isCurrent,
} from './imageUpload/runtimeSupport'

export const createImageUploadRuntime = (
  getContext: () => ImageUploadContext,
): ImageUploadRuntime => {
  return {
    handlePickedFiles: async (files, action, token, revision) => {
      const ctx = getContext()
      if (!isCurrent(ctx, token, revision)) {
        action.onResult?.(false)
        return
      }
      if (!files.length) {
        if (action.kind === 'insert') ctx.restoreOrigin(action.origin)
        action.onResult?.(false)
        return
      }
      if (ctx.legacyFlowRef.current) {
        await startLegacyPick(ctx, files[0], action, token, revision)
        return
      }
      if (action.kind === 'insert') {
        await runOperation(
          ctx,
          {
            kind: 'insert',
            placementTarget: action.placementTarget,
            origin: action.origin,
            history: action.history,
            action: 'insert',
            onResult: action.onResult,
          },
          files,
          token,
          revision,
        )
        return
      }
      await runOperation(
        ctx,
        {
          kind: 'replace',
          blockId: action.blockId,
          expectedUrl: action.expectedUrl,
          action: 'replace',
          onResult: action.onResult,
        },
        files,
        token,
        revision,
      )
    },
    pasteImageFiles: (files, target, anchor, token, revision) => {
      const ctx = getContext()
      void runOperation(
        ctx,
        {
          kind: 'insert',
          placementTarget: target,
          action: 'insert',
          anchor: anchor ?? defaultAnchorForTarget(target),
        },
        files,
        token,
        revision,
      )
    },
    dropImageFiles: (files, target, anchor, token, revision) => {
      const ctx = getContext()
      void runOperation(
        ctx,
        {
          kind: 'insert',
          placementTarget: target,
          action: 'insert',
          anchor: anchor ?? defaultAnchorForTarget(target),
        },
        files,
        token,
        revision,
      )
    },
    startCrop: (block, token, revision) => {
      const ctx = getContext()
      if (!isCurrent(ctx, token, revision) || ctx.isGifBlock(block)) return
      if (ctx.legacyFlowRef.current) {
        void startLegacyRecrop(ctx, block, token, revision)
      } else {
        void startInlineCrop(ctx, block, token, revision)
      }
    },
    applyInlineCrop: async (blockId) => {
      await applyInlineCrop(getContext(), blockId)
    },
    applyLegacyCrop: async () => {
      await applyLegacyCrop(getContext())
    },
    cancelInlineCrop: (blockId) => cancelInlineCrop(getContext(), blockId),
    resetInlineCrop: (blockId) => resetInlineCrop(getContext(), blockId),
    openInlineCropModal: (blockId) =>
      openInlineCropModal(getContext(), blockId),
    closeInlineCropModal: (blockId) =>
      closeInlineCropModal(getContext(), blockId),
    updateInlineCropState: (blockId, state) =>
      updateInlineCropState(getContext(), blockId, state),
    updateInlineCropRect: (blockId, rect) =>
      updateInlineCropRect(getContext(), blockId, rect),
    reportInlineCropNaturalSize: (blockId, size) =>
      reportInlineCropNaturalSize(getContext(), blockId, size),
    closeLegacyCropModal: () => closeLegacyCropModal(getContext()),
    confirmLegacyGif: () => confirmLegacyGif(getContext()),
    cancelLegacyGif: () => cancelLegacyGif(getContext()),
    updateLegacyCropState: (state) =>
      updateLegacyCropState(getContext(), state),
    reportLegacyCropNaturalSize: (size) =>
      reportLegacyCropNaturalSize(getContext(), size),
  }
}
