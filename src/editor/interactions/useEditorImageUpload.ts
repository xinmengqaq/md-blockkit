import { type ChangeEvent, useEffect, useRef, useState } from 'react'

import { getLoadedEditorFeature, loadEditorFeature } from '@/lazy/features'
import { text } from '@/text'
import type { ImageDraft } from '@/images/types'
import type { ImageBlock, InsertionTarget } from '@/model/types'
import type { ValidateFile } from '../types'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { ImagePlacementTarget } from './imagePlacement'
import {
  IMAGE_FILE_ACCEPT,
  revokeSourceUrl,
  type ImageOperationAnchor,
  type ImageOperationFeedback,
  type ImageUploadContext,
  type ImageUploadRuntime,
  type InlineCropSession,
  type LegacyCropSession,
  type LegacyGifSession,
  type PickerAction,
  type RememberedCrop,
} from './imageUploadShared'

export type {
  ImageOperationAnchor,
  ImageOperationFeedback,
  InlineCropSession,
  LegacyCropSession,
  LegacyGifSession,
} from './imageUploadShared'

type EditorImageUploadOptions = {
  model: BlockEditorModel
  imageDrafts: ReadonlyMap<string, ImageDraft>
  readOnly?: boolean
  disabled?: boolean
  legacyImageFlow?: boolean
  validateFile?: ValidateFile
  onDraftCreate?: (draft: ImageDraft) => void
  trackDraftUrl?: (previewUrl: string) => void
}

const FEEDBACK_TIMEOUT_MS = 6000

export const useEditorImageUpload = ({
  model,
  imageDrafts,
  readOnly = false,
  disabled = false,
  legacyImageFlow = false,
  validateFile,
  onDraftCreate,
  trackDraftUrl,
}: EditorImageUploadOptions) => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [error, setErrorState] = useState<string | null>(null)
  const [feedback, setFeedbackState] = useState<ImageOperationFeedback | null>(
    null,
  )
  const [removeBlock, setRemoveBlockState] = useState<ImageBlock | null>(null)
  const [preparingCrop, setPreparingCrop] = useState(false)
  const [inlineCrop, setInlineCropState] = useState<InlineCropSession | null>(
    null,
  )
  const [legacyCropModal, setLegacyCropModalState] =
    useState<LegacyCropSession | null>(null)
  const [legacyGifModal, setLegacyGifModalState] =
    useState<LegacyGifSession | null>(null)

  const inlineCropRef = useRef<InlineCropSession | null>(null)
  const legacyCropRef = useRef<LegacyCropSession | null>(null)
  const legacyGifRef = useRef<LegacyGifSession | null>(null)
  const feedbackRef = useRef<ImageOperationFeedback | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)

  const disabledRef = useRef(disabled)
  const readOnlyRef = useRef(readOnly)
  const legacyFlowRef = useRef(legacyImageFlow)
  const validateFileRef = useRef(validateFile)
  const onDraftCreateRef = useRef(onDraftCreate)
  const trackDraftUrlRef = useRef(trackDraftUrl)
  const imageDraftsRef = useRef(imageDrafts)
  const knownDraftsRef = useRef(new Map<string, ImageDraft>())
  const cropMemoryRef = useRef(new Map<string, RememberedCrop>())
  const pickerActionRef = useRef<PickerAction | null>(null)
  const pickerResolvedRef = useRef(false)
  const operationRef = useRef(0)
  const sessionIdRef = useRef(0)
  const revisionRef = useRef(model.documentRevision)
  const mountedRef = useRef(false)
  const runtimeRef = useRef<ImageUploadRuntime | null>(null)
  const ctxRef = useRef<ImageUploadContext | null>(null)

  disabledRef.current = disabled
  readOnlyRef.current = readOnly
  legacyFlowRef.current = legacyImageFlow
  validateFileRef.current = validateFile
  onDraftCreateRef.current = onDraftCreate
  trackDraftUrlRef.current = trackDraftUrl
  imageDraftsRef.current = imageDrafts

  const commitInlineCrop = (
    next: InlineCropSession | null,
  ): InlineCropSession | null => {
    inlineCropRef.current = next
    setInlineCropState(next)
    return next
  }

  const updateInlineCrop = (
    blockId: string,
    updater: (current: InlineCropSession) => InlineCropSession,
  ) => {
    const current = inlineCropRef.current
    if (!current || current.blockId !== blockId) return
    const next = updater(current)
    if (next === current) return
    inlineCropRef.current = next
    setInlineCropState(next)
  }

  const commitLegacyCrop = (
    next: LegacyCropSession | null,
  ): LegacyCropSession | null => {
    legacyCropRef.current = next
    setLegacyCropModalState(next)
    return next
  }

  const updateLegacyCrop = (
    updater: (current: LegacyCropSession) => LegacyCropSession,
  ) => {
    const current = legacyCropRef.current
    if (!current) return
    const next = updater(current)
    if (next === current) return
    legacyCropRef.current = next
    setLegacyCropModalState(next)
  }

  const commitLegacyGif = (
    next: LegacyGifSession | null,
  ): LegacyGifSession | null => {
    legacyGifRef.current = next
    setLegacyGifModalState(next)
    return next
  }

  const clearFeedbackTimer = () => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = null
    }
  }

  const clearFeedback = () => {
    clearFeedbackTimer()
    feedbackRef.current = null
    setFeedbackState(null)
  }

  const beginOperation = () => {
    operationRef.current += 1
    const inline = inlineCropRef.current
    if (inline?.applying) commitInlineCrop({ ...inline, applying: false })
    const legacy = legacyCropRef.current
    if (legacy?.applying) commitLegacyCrop({ ...legacy, applying: false })
    setPreparingCrop(false)
    if (feedbackRef.current?.kind === 'processing') clearFeedback()
    return operationRef.current
  }

  const showFeedback = (next: ImageOperationFeedback, timeout = false) => {
    clearFeedbackTimer()
    feedbackRef.current = next
    setFeedbackState(next)
    if (timeout) {
      feedbackTimerRef.current = window.setTimeout(() => {
        if (feedbackRef.current === next) {
          feedbackRef.current = null
          setFeedbackState(null)
        }
        feedbackTimerRef.current = null
      }, FEEDBACK_TIMEOUT_MS)
    }
  }

  const restoreOrigin = (origin?: BlockFocusSnapshot | null) => {
    if (origin) model.restoreFocusPosition(origin)
  }

  const findImageBlock = (blockId: string): ImageBlock | undefined => {
    const block = model.blocksRef.current.find((item) => item.id === blockId)
    return block?.type === 'image' ? block : undefined
  }

  const getDraft = (url: string): ImageDraft | undefined =>
    imageDraftsRef.current.get(url) ?? knownDraftsRef.current.get(url)

  const isGifBlock = (block: ImageBlock): boolean => {
    const draft = getDraft(block.url)
    if (draft?.type === 'gif') return true
    if (
      draft?.originalFile.type === 'image/gif' ||
      (!draft?.originalFile.type &&
        /\.gif$/i.test(draft?.originalFile.name ?? ''))
    ) {
      return true
    }
    if (!draft && /\.gif(?:$|[?#])/i.test(block.url)) return true
    return false
  }

  const forgetDraft = (previewUrl: string) => {
    // 已交给宿主的预览地址可能仍被其他实例使用。
    knownDraftsRef.current.delete(previewUrl)
    cropMemoryRef.current.delete(previewUrl)
  }

  const notifyDraft = (draft: ImageDraft) => {
    knownDraftsRef.current.set(draft.previewUrl, draft)
    trackDraftUrlRef.current?.(draft.previewUrl)
    onDraftCreateRef.current?.(draft)
  }

  const ctx: ImageUploadContext = {
    model,
    fileInputRef,
    inlineCropRef,
    legacyCropRef,
    legacyGifRef,
    feedbackRef,
    feedbackTimerRef,
    disabledRef,
    readOnlyRef,
    legacyFlowRef,
    validateFileRef,
    trackDraftUrlRef,
    imageDraftsRef,
    knownDraftsRef,
    cropMemoryRef,
    pickerActionRef,
    pickerResolvedRef,
    operationRef,
    sessionIdRef,
    mountedRef,
    setErrorState,
    setFeedbackState,
    setPreparingCrop,
    setInlineCropState,
    setLegacyCropModalState,
    setLegacyGifModalState,
    commitInlineCrop,
    updateInlineCrop,
    commitLegacyCrop,
    updateLegacyCrop,
    commitLegacyGif,
    clearFeedbackTimer,
    clearFeedback,
    beginOperation,
    showFeedback,
    restoreOrigin,
    getDraft,
    isGifBlock,
    forgetDraft,
    notifyDraft,
  }
  ctxRef.current = ctx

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
    setPreparingCrop(false)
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

  const openInsert = (
    target?: InsertionTarget,
    origin?: BlockFocusSnapshot | null,
    onResult?: (success: boolean) => void,
  ) => {
    if (disabledRef.current || readOnlyRef.current) {
      onResult?.(false)
      return
    }
    const resolvedOrigin =
      origin === undefined ? model.captureFocusPosition() : origin
    openPicker({
      kind: 'insert',
      placementTarget: resolveUploadPlacement(target),
      origin: resolvedOrigin,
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
