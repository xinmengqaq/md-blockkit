import { type ChangeEvent, useEffect, useRef } from 'react'

import { getLoadedEditorFeature, loadEditorFeature } from '@/lazy/features'
import type { HistoryCommitOptions } from '@/model/history'
import { text } from '@/text'
import type { ImageBlock, InsertionTarget } from '@/model/types'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'
import type { ImagePlacementTarget } from './imagePlacement'
import {
  IMAGE_FILE_ACCEPT,
  revokeSourceUrl,
  type ImageOperationAnchor,
  type ImageUploadRuntime,
  type InlineCropSession,
  type LegacyCropSession,
  type PickerAction,
} from './imageUploadShared'
import {
  useImageUploadState,
  type ImageUploadStateOptions,
} from './imageUpload/useImageUploadState'

export type {
  ImageOperationAnchor,
  ImageOperationFeedback,
  InlineCropSession,
  LegacyCropSession,
  LegacyGifSession,
} from './imageUploadShared'

export const useEditorImageUpload = ({
  model,
  imageDrafts,
  readOnly = false,
  disabled = false,
  legacyImageFlow = false,
  validateFile,
  onDraftCreate,
  trackDraftUrl,
}: ImageUploadStateOptions) => {
  const {
    ctxRef,
    error,
    feedback,
    removeBlock,
    preparingCrop,
    inlineCrop,
    legacyCropModal,
    legacyGifModal,
    fileInputRef,
    inlineCropRef,
    legacyCropRef,
    legacyGifRef,
    disabledRef,
    readOnlyRef,
    pickerActionRef,
    pickerResolvedRef,
    operationRef,
    mountedRef,
    setErrorState,
    setRemoveBlockState,
    commitInlineCrop,
    commitLegacyCrop,
    commitLegacyGif,
    clearFeedbackTimer,
    clearFeedback,
    beginOperation,
    restoreOrigin,
    findImageBlock,
    getDraft,
    isGifBlock,
    forgetDraft,
  } = useImageUploadState({
    model,
    imageDrafts,
    readOnly,
    disabled,
    legacyImageFlow,
    validateFile,
    onDraftCreate,
    trackDraftUrl,
  })
  const runtimeRef = useRef<ImageUploadRuntime | null>(null)
  const revisionRef = useRef(model.documentRevision)

  const createRuntime = (
    module: typeof import('./imageUploadRuntime'),
  ): ImageUploadRuntime => {
    if (!runtimeRef.current) {
      runtimeRef.current = module.createImageUploadRuntime(() => {
        if (!ctxRef.current) {
          throw new Error('image upload context unavailable')
        }
        return ctxRef.current
      })
    }
    return runtimeRef.current
  }

  const getLoadedRuntime = (): ImageUploadRuntime | null => {
    if (runtimeRef.current) return runtimeRef.current
    const loaded = getLoadedEditorFeature('image-upload')
    if (!loaded) return null
    return createRuntime(loaded)
  }

  const ensureRuntime = (): Promise<ImageUploadRuntime> => {
    const loaded = getLoadedRuntime()
    if (loaded) return Promise.resolve(loaded)
    return loadEditorFeature('image-upload').then((module) =>
      createRuntime(module),
    )
  }

  const isOperationCurrent = (token: number, revision: number) => {
    const currentRevision =
      ctxRef.current?.model.getDocumentRevision() ??
      model.getDocumentRevision()
    return (
      mountedRef.current &&
      operationRef.current === token &&
      !disabledRef.current &&
      !readOnlyRef.current &&
      currentRevision === revision
    )
  }

  const runDeferredRuntime = (
    start: (runtime: ImageUploadRuntime) => void,
    token: number,
    revision: number,
  ) => {
    const runtime = getLoadedRuntime()
    if (runtime) {
      if (isOperationCurrent(token, revision)) start(runtime)
      return
    }
    void ensureRuntime()
      .then((loaded) => {
        if (!isOperationCurrent(token, revision)) return
        start(loaded)
      })
      .catch(() => {
        if (isOperationCurrent(token, revision)) {
          setErrorState(text.image.uploadLoadFailed)
        }
      })
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      operationRef.current += 1
      clearFeedbackTimer()
      const inline = inlineCropRef.current
      if (inline) revokeSourceUrl(inline.sourceUrl)
      inlineCropRef.current = null
      const legacy = legacyCropRef.current
      if (legacy) revokeSourceUrl(legacy.sourceUrl)
      legacyCropRef.current = null
      const gif = legacyGifRef.current
      if (gif) revokeSourceUrl(gif.previewUrl)
      legacyGifRef.current = null
    }
  }, [])

  const cancelPending = () => {
    beginOperation()
    pickerActionRef.current = null
    pickerResolvedRef.current = false
    const inline = inlineCropRef.current
    if (inline) revokeSourceUrl(inline.sourceUrl)
    commitInlineCrop(null)
    const legacy = legacyCropRef.current
    if (legacy) revokeSourceUrl(legacy.sourceUrl)
    commitLegacyCrop(null)
    const gif = legacyGifRef.current
    if (gif) revokeSourceUrl(gif.previewUrl)
    commitLegacyGif(null)
    clearFeedback()
    setRemoveBlockState(null)
  }

  useEffect(() => {
    if (!disabled && !readOnly) return
    cancelPending()
    setErrorState(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs and state setters used here are stable
  }, [disabled, readOnly])

  useEffect(() => {
    if (revisionRef.current === model.documentRevision) return
    revisionRef.current = model.documentRevision
    cancelPending()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- document switch tears down all in-flight operations
  }, [model.documentRevision])

  const resolveUploadPlacement = (
    target?: InsertionTarget,
  ): ImagePlacementTarget => {
    if (target) {
      return {
        kind: 'block',
        blockId: target.blockId,
        position: target.position,
      }
    }
    const last = model.blocksRef.current.at(-1)
    if (last) {
      return { kind: 'block', blockId: last.id, position: 'after' }
    }
    return {
      kind: 'boundary',
      boundary: 0,
      prevId: null,
      nextId: null,
    }
  }

  const openPicker = (action: PickerAction) => {
    if (disabledRef.current || readOnlyRef.current) return
    beginOperation()
    setErrorState(null)
    pickerActionRef.current = action
    pickerResolvedRef.current = false
    fileInputRef.current?.click()
  }

  type ImageInsertOptions = {
    placementTarget?: ImagePlacementTarget
    history?: HistoryCommitOptions
  }

  const openInsert = (
    target?: InsertionTarget,
    origin?: BlockFocusSnapshot | null,
    onResult?: (success: boolean) => void,
    options?: ImageInsertOptions,
  ) => {
    if (disabledRef.current || readOnlyRef.current) {
      onResult?.(false)
      return
    }
    const resolvedOrigin =
      origin === undefined ? model.captureFocusPosition() : origin
    openPicker({
      kind: 'insert',
      placementTarget:
        options?.placementTarget ?? resolveUploadPlacement(target),
      origin: resolvedOrigin,
      history: options?.history,
      onResult,
    })
  }

  const openReplace = (
    blockId: string,
    onResult?: (success: boolean) => void,
  ) => {
    if (disabledRef.current || readOnlyRef.current) {
      onResult?.(false)
      return
    }
    const block = findImageBlock(blockId)
    if (!block) {
      onResult?.(false)
      return
    }
    openPicker({
      kind: 'replace',
      blockId: block.id,
      expectedUrl: block.url,
      onResult,
    })
  }

  const cancelPicker = () => {
    if (pickerResolvedRef.current) return
    const action = pickerActionRef.current
    pickerActionRef.current = null
    if (action?.kind === 'insert') restoreOrigin(action.origin)
    action?.onResult?.(false)
  }

  const selectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const files = Array.from(input.files ?? [])
    input.value = ''
    pickerResolvedRef.current = true
    const action = pickerActionRef.current
    pickerActionRef.current = null
    if (!action || disabledRef.current || readOnlyRef.current) {
      action?.onResult?.(false)
      return
    }
    if (!files.length) {
      if (action.kind === 'insert') restoreOrigin(action.origin)
      action.onResult?.(false)
      return
    }
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    const failLoaded = () => {
      if (!isOperationCurrent(token, revision)) {
        action.onResult?.(false)
        return
      }
      setErrorState(text.image.uploadLoadFailed)
      if (action.kind === 'insert') restoreOrigin(action.origin)
      action.onResult?.(false)
    }
    const dispatch = (runtime: ImageUploadRuntime) => {
      if (!isOperationCurrent(token, revision)) {
        action.onResult?.(false)
        return
      }
      void runtime
        .handlePickedFiles(files, action, token, revision)
        .catch(() => {})
    }
    const runtime = getLoadedRuntime()
    if (runtime) {
      dispatch(runtime)
      return
    }
    void ensureRuntime().then(dispatch).catch(failLoaded)
  }

  const pasteImageFiles = (
    files: File[],
    target: ImagePlacementTarget,
    anchor?: ImageOperationAnchor,
  ) => {
    if (
      disabledRef.current ||
      readOnlyRef.current ||
      !files.length
    ) {
      return
    }
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    runDeferredRuntime(
      (runtime) => runtime.pasteImageFiles(files, target, anchor, token, revision),
      token,
      revision,
    )
  }

  const dropImageFiles = (
    files: File[],
    target: ImagePlacementTarget,
    anchor?: ImageOperationAnchor,
  ) => {
    if (
      disabledRef.current ||
      readOnlyRef.current ||
      !files.length
    ) {
      return
    }
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    runDeferredRuntime(
      (runtime) => runtime.dropImageFiles(files, target, anchor, token, revision),
      token,
      revision,
    )
  }

  const startCrop = (block: ImageBlock) => {
    if (
      disabledRef.current ||
      readOnlyRef.current ||
      isGifBlock(block)
    ) {
      return
    }
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    runDeferredRuntime(
      (runtime) => runtime.startCrop(block, token, revision),
      token,
      revision,
    )
  }

  const confirmRemove = () => {
    if (disabledRef.current || readOnlyRef.current || !removeBlock) return
    model.deleteToolbarBlock(removeBlock.id)
    setRemoveBlockState(null)
  }

  const setError = (message: string | null) => {
    setErrorState(message)
  }

  return {
    accept: IMAGE_FILE_ACCEPT,
    error,
    feedback,
    fileInputRef,
    preparingCrop,
    removeBlock,
    inlineCrop,
    legacyImageFlow,
    legacyCropModal,
    legacyGifModal,
    multiple: !legacyImageFlow,
    supportsDragDrop: !legacyImageFlow,
    applyInlineCrop: (blockId: string) =>
      getLoadedRuntime()?.applyInlineCrop(blockId) ?? Promise.resolve(),
    applyLegacyCrop: () =>
      getLoadedRuntime()?.applyLegacyCrop() ?? Promise.resolve(),
    forgetDraft,
    cancelInlineCrop: (blockId?: string) =>
      getLoadedRuntime()?.cancelInlineCrop(blockId),
    cancelLegacyGif: () => getLoadedRuntime()?.cancelLegacyGif(),
    cancelPicker,
    closeInlineCropModal: (blockId: string) =>
      getLoadedRuntime()?.closeInlineCropModal(blockId),
    closeLegacyCropModal: () => getLoadedRuntime()?.closeLegacyCropModal(),
    confirmLegacyGif: () => getLoadedRuntime()?.confirmLegacyGif(),
    confirmRemove,
    dropImageFiles,
    getDraft,
    isGifBlock,
    openInlineCropModal: (blockId: string) =>
      getLoadedRuntime()?.openInlineCropModal(blockId),
    openInsert,
    openReplace,
    pasteImageFiles,
    reportInlineCropNaturalSize: (
      blockId: string,
      size: { width: number; height: number },
    ) => getLoadedRuntime()?.reportInlineCropNaturalSize(blockId, size),
    reportLegacyCropNaturalSize: (size: { width: number; height: number }) =>
      getLoadedRuntime()?.reportLegacyCropNaturalSize(size),
    resetInlineCrop: (blockId: string) =>
      getLoadedRuntime()?.resetInlineCrop(blockId),
    selectFile,
    setError,
    setRemoveBlock: setRemoveBlockState,
    startCrop,
    updateInlineCropRect: (
      blockId: string,
      rect: InlineCropSession['state']['rect'],
    ) => getLoadedRuntime()?.updateInlineCropRect(blockId, rect),
    updateInlineCropState: (
      blockId: string,
      state: InlineCropSession['state'],
    ) => getLoadedRuntime()?.updateInlineCropState(blockId, state),
    updateLegacyCropState: (state: LegacyCropSession['state']) =>
      getLoadedRuntime()?.updateLegacyCropState(state),
  }
}

export type EditorImageUpload = ReturnType<typeof useEditorImageUpload>
