import { useRef, useState } from 'react'

import type { ImageDraft } from '@/images/types'
import type { ImageBlock } from '@/model/types'
import type { ValidateFile } from '../../types'
import type { BlockFocusSnapshot } from '../../selection/useBlockFocus'
import type { BlockEditorModel } from '../../useBlockEditorModel'
import type {
  ImageOperationFeedback,
  ImageUploadContext,
  InlineCropSession,
  LegacyCropSession,
  LegacyGifSession,
  PickerAction,
  RememberedCrop,
} from '../imageUploadShared'

export type ImageUploadStateOptions = {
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

export const useImageUploadState = ({
  model,
  imageDrafts,
  readOnly = false,
  disabled = false,
  legacyImageFlow = false,
  validateFile,
  onDraftCreate,
  trackDraftUrl,
}: ImageUploadStateOptions) => {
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
  const mountedRef = useRef(false)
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

  return {
    ctx,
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
    notifyDraft,
  }
}
