import { type ChangeEvent, useEffect, useRef, useState } from 'react'

import {
  updateCropRect,
  createFullCropState,
  cropStateToPixels,
  cropStatesEqual,
  isFullOriginalCropState,
  type CropRect,
  type ImageCropState,
} from '@/images/crop/cropState'
import { createCroppedImageBlob } from '@/images/crop/cropImage'
import { createImageDraft, releaseImageDraft } from '@/images/drafts'
import type { ImageDraft } from '@/images/types'
import { isBlockEmpty } from '@/model/blockModel'
import { createBlockByType } from '@/model/commands'
import type { ImageBlock, InsertionTarget } from '@/model/types'
import { text } from '@/text'

import type { BlockEditorModel } from '../useBlockEditorModel'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'
import type { ValidateFile } from '../types'
import {
  IMAGE_FILE_ACCEPT,
  decodeImageFile,
  getImageFileTechnicalError,
  getImageOutputType,
  isGifFile,
  validateWithHost,
} from './imageFilePolicy'
import {
  applyImagePlacement,
  type ImagePlacementTarget,
} from './imagePlacement'

export type ImageOperationAnchor = {
  blockId?: string
  x?: number
  y?: number
}

export type ImageOperationFeedback = {
  kind: 'processing' | 'error'
  message: string
  anchor?: ImageOperationAnchor
}

export type InlineCropSession = {
  blockId: string
  blockUrl: string
  sourceFile: File
  sourceUrl: string
  state: ImageCropState
  initial: ImageCropState
  naturalSize: { width: number; height: number } | null
  remoteOnly: boolean
  modalOpen: boolean
  applying: boolean
  error: string | null
}

export type LegacyCropSession = {
  id: number
  mode: 'insert' | 'replace' | 'recrop'
  file: File
  sourceUrl: string
  placementTarget?: ImagePlacementTarget
  blockId?: string
  expectedUrl?: string
  origin?: BlockFocusSnapshot | null
  onResult?: (success: boolean) => void
  state: ImageCropState
  initial: ImageCropState | null
  naturalSize: { width: number; height: number } | null
  applying: boolean
  error: string | null
}

export type LegacyGifSession = {
  id: number
  mode: 'insert' | 'replace'
  file: File
  previewUrl: string
  placementTarget?: ImagePlacementTarget
  blockId?: string
  expectedUrl?: string
  origin?: BlockFocusSnapshot | null
  onResult?: (success: boolean) => void
}

type PickerAction =
  | {
      kind: 'insert'
      placementTarget: ImagePlacementTarget
      origin: BlockFocusSnapshot | null
      onResult?: (success: boolean) => void
    }
  | {
      kind: 'replace'
      blockId: string
      expectedUrl: string
      onResult?: (success: boolean) => void
    }

type IncomingOperation =
  | {
      kind: 'insert'
      placementTarget: ImagePlacementTarget
      origin?: BlockFocusSnapshot | null
      action: 'insert'
      anchor?: ImageOperationAnchor
      onResult?: (success: boolean) => void
    }
  | {
      kind: 'replace'
      blockId: string
      expectedUrl: string
      action: 'replace'
      anchor?: ImageOperationAnchor
      onResult?: (success: boolean) => void
    }

type RememberedCrop = {
  state: ImageCropState
  naturalSize: { width: number; height: number } | null
}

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

const loadStaticImageFile = async (url: string): Promise<File> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error('image unavailable')
  const blob = await response.blob()
  if (!blob.type.startsWith('image/') || blob.type === 'image/gif') {
    throw new Error('unsupported image')
  }
  return new File([blob], 'content-image', { type: blob.type })
}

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

  const showFeedback = (
    next: ImageOperationFeedback,
    timeout = false,
  ) => {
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

  const setError = (message: string | null) => {
    setErrorState(message)
  }

  const restoreOrigin = (origin?: BlockFocusSnapshot | null) => {
    if (origin) model.restoreFocusPosition(origin)
  }

  const isCurrent = (token: number, revision: number) =>
    mountedRef.current &&
    operationRef.current === token &&
    !disabledRef.current &&
    !readOnlyRef.current &&
    model.getDocumentRevision() === revision

  const isPlacementTargetAlive = (
    blocks: BlockEditorModel['blocksRef']['current'],
    target: ImagePlacementTarget,
  ): boolean => {
    if (target.kind === 'block') {
      return blocks.some((block) => block.id === target.blockId)
    }
    if (target.kind === 'text-split') {
      const block = blocks.find((item) => item.id === target.blockId)
      return Boolean(
        block &&
          block.type === target.expectedType &&
          block.html === target.expectedHtml,
      )
    }
    if (target.kind === 'replace-blocks') {
      return (
        target.blockIds.length > 0 &&
        target.blockIds.every((id) => blocks.some((block) => block.id === id))
      )
    }
    if (target.replaceBlockId) {
      const block = blocks.find((item) => item.id === target.replaceBlockId)
      return Boolean(
        block &&
          block.type === 'paragraph' &&
          isBlockEmpty(block) &&
          (target.replaceExpectedHtml === undefined ||
            block.html === target.replaceExpectedHtml),
      )
    }
    if (target.prevId) {
      return blocks.some((block) => block.id === target.prevId)
    }
    if (target.nextId) {
      return blocks.some((block) => block.id === target.nextId)
    }
    return blocks.length === 0
  }

  const isOperationTargetAlive = (operation: IncomingOperation): boolean => {
    const blocks = model.blocksRef.current
    if (operation.kind === 'insert') {
      return isPlacementTargetAlive(blocks, operation.placementTarget)
    }
    const block = blocks.find((item) => item.id === operation.blockId)
    return Boolean(
      block &&
        block.type === 'image' &&
        block.url === operation.expectedUrl,
    )
  }

  const notifyDraft = (draft: ImageDraft) => {
    knownDraftsRef.current.set(draft.previewUrl, draft)
    trackDraftUrlRef.current?.(draft.previewUrl)
    onDraftCreateRef.current?.(draft)
  }

  const forgetDraft = (previewUrl: string) => {
    // 已交给宿主的预览地址可能仍被其他实例使用。
    knownDraftsRef.current.delete(previewUrl)
    cropMemoryRef.current.delete(previewUrl)
  }

  const releaseInternalDrafts = (drafts: ImageDraft[]) => {
    drafts.forEach((draft) => releaseImageDraft(draft))
  }

  const revokeSource = (url: string | null | undefined) => {
    if (url) URL.revokeObjectURL(url)
  }

  const exitInlineCrop = (session: InlineCropSession) => {
    revokeSource(session.sourceUrl)
    if (inlineCropRef.current === session) commitInlineCrop(null)
  }

  const closeLegacyCropSession = (
    session: LegacyCropSession,
    restoreOriginOnClose = false,
  ) => {
    revokeSource(session.sourceUrl)
    if (legacyCropRef.current?.id === session.id) commitLegacyCrop(null)
    if (restoreOriginOnClose && session.mode === 'insert') {
      restoreOrigin(session.origin)
    }
  }

  const settleSessionResult = (
    session: { onResult?: (success: boolean) => void },
    success: boolean,
  ) => {
    const callback = session.onResult
    if (!callback) return
    session.onResult = undefined
    callback(success)
  }

  const getDraft = (url: string): ImageDraft | undefined =>
    imageDraftsRef.current.get(url) ?? knownDraftsRef.current.get(url)

  const isGifBlock = (block: ImageBlock): boolean => {
    const draft = getDraft(block.url)
    if (draft?.type === 'gif') return true
    if (
      draft?.originalFile.type === 'image/gif' ||
      (!draft?.originalFile.type && /\.gif$/i.test(draft?.originalFile.name ?? ''))
    ) {
      return true
    }
    if (!draft && /\.gif(?:$|[?#])/i.test(block.url)) return true
    return false
  }

  const findImageBlock = (blockId: string): ImageBlock | undefined => {
    const block = model.blocksRef.current.find((item) => item.id === blockId)
    return block?.type === 'image' ? block : undefined
  }

  const makeImageBlock = (draft: ImageDraft): ImageBlock => ({
    ...(createBlockByType('image') as ImageBlock),
    url: draft.previewUrl,
    alt: '',
  })

  const createDraftBlock = (draft: ImageDraft) => makeImageBlock(draft)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      operationRef.current += 1
      clearFeedbackTimer()
      const inline = inlineCropRef.current
      if (inline) revokeSource(inline.sourceUrl)
      inlineCropRef.current = null
      const legacy = legacyCropRef.current
      if (legacy) revokeSource(legacy.sourceUrl)
      legacyCropRef.current = null
      const gif = legacyGifRef.current
      if (gif) revokeSource(gif.previewUrl)
      legacyGifRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!disabled && !readOnly) return
    beginOperation()
    pickerActionRef.current = null
    pickerResolvedRef.current = false
    const inline = inlineCropRef.current
    if (inline) revokeSource(inline.sourceUrl)
    commitInlineCrop(null)
    const legacy = legacyCropRef.current
    if (legacy) revokeSource(legacy.sourceUrl)
    commitLegacyCrop(null)
    const gif = legacyGifRef.current
    if (gif) revokeSource(gif.previewUrl)
    commitLegacyGif(null)
    clearFeedback()
    setPreparingCrop(false)
    setRemoveBlockState(null)
    setErrorState(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs and state setters used here are stable
  }, [disabled, readOnly])

  useEffect(() => {
    if (revisionRef.current === model.documentRevision) return
    revisionRef.current = model.documentRevision
    beginOperation()
    pickerActionRef.current = null
    pickerResolvedRef.current = false
    const inline = inlineCropRef.current
    if (inline) revokeSource(inline.sourceUrl)
    commitInlineCrop(null)
    const legacy = legacyCropRef.current
    if (legacy) revokeSource(legacy.sourceUrl)
    commitLegacyCrop(null)
    const gif = legacyGifRef.current
    if (gif) revokeSource(gif.previewUrl)
    commitLegacyGif(null)
    clearFeedback()
    setPreparingCrop(false)
    setRemoveBlockState(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- document switch tears down all in-flight operations
  }, [model.documentRevision])

  const openPicker = (action: PickerAction) => {
    if (disabledRef.current || readOnlyRef.current) return
    beginOperation()
    setErrorState(null)
    pickerActionRef.current = action
    pickerResolvedRef.current = false
    fileInputRef.current?.click()
  }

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

  const openLegacyCrop = (
    file: File,
    action: PickerAction,
    mode: LegacyCropSession['mode'] = action.kind,
  ): LegacyCropSession => {
    const session: LegacyCropSession = {
      id: ++sessionIdRef.current,
      mode,
      file,
      sourceUrl: URL.createObjectURL(file),
      placementTarget:
        action.kind === 'insert' ? action.placementTarget : undefined,
      blockId: action.kind === 'replace' ? action.blockId : undefined,
      expectedUrl: action.kind === 'replace' ? action.expectedUrl : undefined,
      origin: action.kind === 'insert' ? action.origin : undefined,
      onResult: action.onResult,
      state: createFullCropState(),
      initial: null,
      naturalSize: null,
      applying: false,
      error: null,
    }
    commitLegacyCrop(session)
    return session
  }

  const openLegacyGif = (file: File, action: PickerAction) => {
    const session: LegacyGifSession = {
      id: ++sessionIdRef.current,
      mode: action.kind,
      file,
      previewUrl: URL.createObjectURL(file),
      placementTarget:
        action.kind === 'insert' ? action.placementTarget : undefined,
      blockId: action.kind === 'replace' ? action.blockId : undefined,
      expectedUrl: action.kind === 'replace' ? action.expectedUrl : undefined,
      origin: action.kind === 'insert' ? action.origin : undefined,
      onResult: action.onResult,
    }
    commitLegacyGif(session)
  }

  const startLegacyPick = async (
    file: File,
    action: PickerAction,
  ) => {
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    const technical = getImageFileTechnicalError(file)
    if (technical) {
      setErrorState(technical)
      if (action.kind === 'insert') restoreOrigin(action.origin)
      action.onResult?.(false)
      return
    }
    const openLegacySession = () => {
      if (!isCurrent(token, revision)) {
        action.onResult?.(false)
        return
      }
      if (action.kind === 'replace') {
        const block = findImageBlock(action.blockId)
        if (!block || block.url !== action.expectedUrl) {
          action.onResult?.(false)
          return
        }
      }
      if (isGifFile(file)) {
        openLegacyGif(file, action)
      } else {
        openLegacyCrop(file, action)
      }
    }
    if (!validateFileRef.current) {
      openLegacySession()
      return
    }
    const validation = await validateWithHost(
      validateFileRef.current,
      {
        file,
        purpose: 'image',
        action: action.kind === 'replace' ? 'replace' : 'insert',
      },
      {
        defaultReason: text.image.validationDefaultReject,
        failureReason: text.image.validationFailed,
      },
    )
    if (!isCurrent(token, revision)) {
      action.onResult?.(false)
      return
    }
    if (!validation.allowed) {
      setErrorState(validation.reason)
      if (action.kind === 'insert') restoreOrigin(action.origin)
      action.onResult?.(false)
      return
    }
    openLegacySession()
  }

  const defaultAnchorForTarget = (
    target: ImagePlacementTarget,
  ): ImageOperationAnchor => {
    if (target.kind === 'block') return { blockId: target.blockId }
    if (target.kind === 'text-split') return { blockId: target.blockId }
    if (target.kind === 'replace-blocks') {
      return { blockId: target.blockIds[0] }
    }
    return {
      blockId:
        target.replaceBlockId ?? target.nextId ?? target.prevId ?? undefined,
    }
  }

  const runOperation = async (
    operation: IncomingOperation,
    files: File[],
  ) => {
    let settled = false
    const settle = (success: boolean) => {
      if (settled) return
      settled = true
      operation.onResult?.(success)
    }
    if (disabledRef.current || readOnlyRef.current || !files.length) {
      settle(false)
      return
    }
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    if (!isOperationTargetAlive(operation)) {
      settle(false)
      return
    }
    const incoming = operation.kind === 'replace' ? files.slice(0, 1) : files
    const anchor =
      operation.anchor ??
      (operation.kind === 'replace'
        ? { blockId: operation.blockId }
        : defaultAnchorForTarget(operation.placementTarget))
    showFeedback({
      kind: 'processing',
      message: text.image.processing,
      anchor,
    })
    const failures: string[] = []
    const successfulFiles: File[] = []
    for (const file of incoming) {
      if (!isCurrent(token, revision)) {
        settle(false)
        return
      }
      if (!isOperationTargetAlive(operation)) {
        clearFeedback()
        settle(false)
        return
      }
      const technical = getImageFileTechnicalError(file)
      if (technical) {
        failures.push(technical)
        continue
      }
      const validation = await validateWithHost(
        validateFileRef.current,
        { file, purpose: 'image', action: operation.action },
        {
          defaultReason: text.image.validationDefaultReject,
          failureReason: text.image.validationFailed,
        },
      )
      if (!isCurrent(token, revision)) {
        settle(false)
        return
      }
      if (!isOperationTargetAlive(operation)) {
        clearFeedback()
        settle(false)
        return
      }
      if (!validation.allowed) {
        failures.push(validation.reason)
        continue
      }
      try {
        await decodeImageFile(file)
      } catch {
        if (!isCurrent(token, revision)) {
          settle(false)
          return
        }
        if (!isOperationTargetAlive(operation)) {
          clearFeedback()
          settle(false)
          return
        }
        failures.push(text.image.decodeFailed)
        continue
      }
      if (!isCurrent(token, revision)) {
        settle(false)
        return
      }
      if (!isOperationTargetAlive(operation)) {
        clearFeedback()
        settle(false)
        return
      }
      successfulFiles.push(file)
    }
    if (!isCurrent(token, revision)) {
      settle(false)
      return
    }
    if (!isOperationTargetAlive(operation)) {
      clearFeedback()
      settle(false)
      return
    }

    if (!successfulFiles.length) {
      if (failures.length) {
        const message = [...new Set(failures)].join('；')
        showFeedback({ kind: 'error', message, anchor }, true)
        if (operation.kind === 'insert' && operation.origin) {
          restoreOrigin(operation.origin)
        }
      } else {
        clearFeedback()
      }
      settle(false)
      return
    }

    const drafts = successfulFiles.map((file) => createImageDraft(file, file))
    if (operation.kind === 'insert') {
      const imageBlocks = drafts.map((draft) => createDraftBlock(draft))
      const result = applyImagePlacement(
        model.blocksRef.current,
        imageBlocks,
        operation.placementTarget,
      )
      if (!result) {
        releaseInternalDrafts(drafts)
        if (isCurrent(token, revision)) clearFeedback()
        settle(false)
        return
      }
      model.commit(result.blocks)
      model.clearBlockSelection()
      drafts.forEach(notifyDraft)
      model.focusBlock(result.firstImageId)
      if (failures.length) {
        showFeedback(
          {
            kind: 'error',
            message: [...new Set(failures)].join('；'),
            anchor,
          },
          true,
        )
      } else {
        clearFeedback()
      }
      settle(true)
      return
    }

    const draft = drafts[0]
    const block = findImageBlock(operation.blockId)
    if (!block || block.url !== operation.expectedUrl) {
      releaseInternalDrafts(drafts)
      if (isCurrent(token, revision)) clearFeedback()
      settle(false)
      return
    }
    model.replaceBlock({ ...block, url: draft.previewUrl })
    notifyDraft(draft)
    model.focusBlock(block.id)
    if (failures.length) {
      showFeedback(
        {
          kind: 'error',
          message: [...new Set(failures)].join('；'),
          anchor,
        },
        true,
      )
    } else {
      clearFeedback()
    }
    settle(true)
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
    if (legacyFlowRef.current) {
      void startLegacyPick(files[0], action)
      return
    }
    if (action.kind === 'insert') {
      void runOperation(
        {
          kind: 'insert',
          placementTarget: action.placementTarget,
          origin: action.origin,
          action: 'insert',
          onResult: action.onResult,
        },
        files,
      )
      return
    }
    void runOperation(
      {
        kind: 'replace',
        blockId: action.blockId,
        expectedUrl: action.expectedUrl,
        action: 'replace',
        onResult: action.onResult,
      },
      files,
    )
  }

  const pasteImageFiles = (
    files: File[],
    target: ImagePlacementTarget,
    anchor?: ImageOperationAnchor,
  ) => {
    if (disabledRef.current || readOnlyRef.current) return
    void runOperation(
      {
        kind: 'insert',
        placementTarget: target,
        action: 'insert',
        anchor: anchor ?? defaultAnchorForTarget(target),
      },
      files,
    )
  }

  const dropImageFiles = (
    files: File[],
    target: ImagePlacementTarget,
    anchor?: ImageOperationAnchor,
  ) => {
    if (disabledRef.current || readOnlyRef.current) return
    void runOperation(
      {
        kind: 'insert',
        placementTarget: target,
        action: 'insert',
        anchor: anchor ?? defaultAnchorForTarget(target),
      },
      files,
    )
  }

  const resolveCropSource = async (
    block: ImageBlock,
  ): Promise<{ file: File; remoteOnly: boolean } | null> => {
    if (isGifBlock(block) || !block.url) return null
    const draft = getDraft(block.url)
    if (draft?.type === 'static') {
      return { file: draft.originalFile, remoteOnly: false }
    }
    try {
      const file = await loadStaticImageFile(block.url)
      return { file, remoteOnly: true }
    } catch {
      return null
    }
  }

  const startInlineCrop = async (block: ImageBlock) => {
    if (disabledRef.current || readOnlyRef.current || isGifBlock(block)) return
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    clearFeedback()
    setErrorState(null)
    setPreparingCrop(true)
    try {
      const resolved = await resolveCropSource(block)
      if (!isCurrent(token, revision)) return
      if (!resolved) {
        setErrorState(text.image.cropErrorLoad)
        return
      }
      const current = findImageBlock(block.id)
      if (!current || current.url !== block.url) return
      const remembered = cropMemoryRef.current.get(block.url)
      const state = remembered ? remembered.state : createFullCropState()
      const initial = remembered ? remembered.state : createFullCropState()
      const sourceUrl = URL.createObjectURL(resolved.file)
      const previous = inlineCropRef.current
      if (previous) revokeSource(previous.sourceUrl)
      commitInlineCrop({
        blockId: block.id,
        blockUrl: block.url,
        sourceFile: resolved.file,
        sourceUrl,
        state,
        initial,
        naturalSize: remembered?.naturalSize ?? null,
        remoteOnly: resolved.remoteOnly,
        modalOpen: false,
        applying: false,
        error: null,
      })
    } finally {
      if (mountedRef.current && token === operationRef.current) {
        setPreparingCrop(false)
      }
    }
  }

  const startLegacyRecrop = async (block: ImageBlock) => {
    if (disabledRef.current || readOnlyRef.current || isGifBlock(block)) return
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    clearFeedback()
    setErrorState(null)
    setPreparingCrop(true)
    try {
      const resolved = await resolveCropSource(block)
      if (!isCurrent(token, revision)) return
      if (!resolved) {
        setErrorState(text.image.cropErrorLoad)
        return
      }
      const current = findImageBlock(block.id)
      if (!current || current.url !== block.url) return
      const remembered = cropMemoryRef.current.get(block.url)
      const state = remembered ? remembered.state : createFullCropState()
      const session: LegacyCropSession = {
        id: ++sessionIdRef.current,
        mode: 'recrop',
        file: resolved.file,
        sourceUrl: URL.createObjectURL(resolved.file),
        blockId: block.id,
        expectedUrl: block.url,
        state,
        initial: remembered ? remembered.state : null,
        naturalSize: remembered?.naturalSize ?? null,
        applying: false,
        error: null,
      }
      commitLegacyCrop(session)
    } finally {
      if (mountedRef.current && token === operationRef.current) {
        setPreparingCrop(false)
      }
    }
  }

  const startCrop = (block: ImageBlock) => {
    if (legacyFlowRef.current) {
      void startLegacyRecrop(block)
    } else {
      void startInlineCrop(block)
    }
  }

  const reportInlineCropNaturalSize = (
    blockId: string,
    size: { width: number; height: number },
  ) => {
    updateInlineCrop(blockId, (current) => {
      let next: InlineCropSession = { ...current, naturalSize: size }
      if (size.width > 0 && size.height > 0) {
        if (next.state.aspect === null) {
          next = { ...next, state: createFullCropState(size.width, size.height) }
        }
        if (next.initial.aspect === null) {
          next = {
            ...next,
            initial: createFullCropState(size.width, size.height),
          }
        }
      }
      return next
    })
  }

  const updateInlineCropState = (blockId: string, state: ImageCropState) => {
    updateInlineCrop(blockId, (current) =>
      current.applying ? current : { ...current, state },
    )
  }

  const updateInlineCropRect = (blockId: string, rect: CropRect) => {
    updateInlineCrop(blockId, (current) => {
      if (current.applying) return current
      return {
        ...current,
        state: updateCropRect(
          current.state,
          rect,
          current.naturalSize?.width,
          current.naturalSize?.height,
        ),
      }
    })
  }

  const resetInlineCrop = (blockId: string) => {
    updateInlineCrop(blockId, (current) => {
      if (current.applying) return current
      const natural = current.naturalSize
      return {
        ...current,
        state: natural
          ? createFullCropState(natural.width, natural.height)
          : createFullCropState(),
        error: null,
      }
    })
  }

  const openInlineCropModal = (blockId: string) => {
    updateInlineCrop(blockId, (current) =>
      current.applying ? current : { ...current, modalOpen: true },
    )
  }

  const closeInlineCropModal = (blockId: string) => {
    updateInlineCrop(blockId, (current) => ({ ...current, modalOpen: false }))
  }

  const cancelInlineCrop = (blockId?: string) => {
    const current = inlineCropRef.current
    if (!current) return
    if (blockId && current.blockId !== blockId) return
    beginOperation()
    const active = inlineCropRef.current
    if (active) exitInlineCrop(active)
  }

  const applyInlineCrop = async (blockId: string) => {
    const current = inlineCropRef.current
    if (!current || current.blockId !== blockId || current.applying) return
    if (disabledRef.current || readOnlyRef.current) return
    const natural = current.naturalSize
    if (!natural || current.state.aspect === null) {
      updateInlineCrop(blockId, (session) => ({
        ...session,
        error: text.image.cropErrorPrepare,
      }))
      return
    }
    if (cropStatesEqual(current.state, current.initial)) {
      exitInlineCrop(current)
      model.focusBlock(current.blockId)
      return
    }
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    const blockUrl = current.blockUrl

    if (isFullOriginalCropState(current.state, natural.width, natural.height)) {
      const block = findImageBlock(current.blockId)
      if (!block || block.url !== blockUrl) {
        exitInlineCrop(current)
        return
      }
      const draft = createImageDraft(current.sourceFile, current.sourceFile)
      model.replaceBlock({ ...block, url: draft.previewUrl })
      notifyDraft(draft)
      cropMemoryRef.current.set(draft.previewUrl, {
        state: current.state,
        naturalSize: natural,
      })
      exitInlineCrop(current)
      model.focusBlock(block.id)
      return
    }

    const sourceUrl = current.sourceUrl
    const pixels = cropStateToPixels(current.state, natural.width, natural.height)
    const rotation = current.state.rotation
    updateInlineCrop(blockId, (session) => ({
      ...session,
      applying: true,
      error: null,
    }))
    try {
      const blob = await createCroppedImageBlob(
        sourceUrl,
        pixels,
        rotation,
        getImageOutputType(current.sourceFile),
      )
      if (!isCurrent(token, revision)) return
      const active = inlineCropRef.current
      if (
        !active ||
        active.blockId !== blockId ||
        active.blockUrl !== blockUrl ||
        active.sourceUrl !== sourceUrl
      ) {
        return
      }
      const block = findImageBlock(blockId)
      if (!block || block.url !== blockUrl) {
        exitInlineCrop(active)
        return
      }
      const draft = createImageDraft(current.sourceFile, blob)
      model.replaceBlock({ ...block, url: draft.previewUrl })
      notifyDraft(draft)
      cropMemoryRef.current.set(draft.previewUrl, {
        state: active.state,
        naturalSize: natural,
      })
      exitInlineCrop(active)
      model.focusBlock(block.id)
    } catch {
      if (!isCurrent(token, revision)) return
      const active = inlineCropRef.current
      if (!active || active.blockId !== blockId || active.sourceUrl !== sourceUrl) {
        return
      }
      updateInlineCrop(blockId, (session) => ({
        ...session,
        applying: false,
        error: text.image.cropErrorGenerate,
      }))
    }
  }

  const updateLegacyCropState = (state: ImageCropState) => {
    updateLegacyCrop((current) =>
      current.applying ? current : { ...current, state },
    )
  }

  const reportLegacyCropNaturalSize = (size: {
    width: number
    height: number
  }) => {
    updateLegacyCrop((current) => {
      let next: LegacyCropSession = { ...current, naturalSize: size }
      if (size.width > 0 && size.height > 0 && next.state.aspect === null) {
        next = { ...next, state: { ...next.state, aspect: size.width / size.height } }
      }
      if (next.mode === 'recrop' && next.initial === null) {
        next = { ...next, initial: createFullCropState(size.width, size.height) }
      }
      return next
    })
  }

  const applyLegacyDraft = (
    session: LegacyCropSession,
    draft: ImageDraft,
    token: number,
    revision: number,
  ) => {
    if (!isCurrent(token, revision)) {
      releaseImageDraft(draft)
      settleSessionResult(session, false)
      return
    }
    if (session.mode === 'insert') {
      if (!session.placementTarget) {
        releaseImageDraft(draft)
        settleSessionResult(session, false)
        return
      }
      const result = applyImagePlacement(
        model.blocksRef.current,
        [makeImageBlock(draft)],
        session.placementTarget,
      )
      if (!result) {
        releaseImageDraft(draft)
        closeLegacyCropSession(session)
        settleSessionResult(session, false)
        return
      }
      model.commit(result.blocks)
      model.clearBlockSelection()
      notifyDraft(draft)
      closeLegacyCropSession(session)
      model.focusBlock(result.firstImageId)
      settleSessionResult(session, true)
      return
    }
    const block = findImageBlock(session.blockId ?? '')
    if (!block || block.url !== session.expectedUrl) {
      releaseImageDraft(draft)
      closeLegacyCropSession(session)
      settleSessionResult(session, false)
      return
    }
    model.replaceBlock({ ...block, url: draft.previewUrl })
    notifyDraft(draft)
    if (session.mode === 'recrop' && session.naturalSize) {
      cropMemoryRef.current.set(draft.previewUrl, {
        state: session.state,
        naturalSize: session.naturalSize,
      })
    }
    closeLegacyCropSession(session)
    model.focusBlock(block.id)
    settleSessionResult(session, true)
  }

  const applyLegacyCrop = async () => {
    const session = legacyCropRef.current
    if (!session || session.applying) return
    if (disabledRef.current || readOnlyRef.current) return
    const natural = session.naturalSize
    if (!natural || session.state.aspect === null) {
      updateLegacyCrop((current) => ({
        ...current,
        error: text.image.cropErrorPrepare,
      }))
      settleSessionResult(session, false)
      return
    }
    if (
      session.mode === 'recrop' &&
      session.initial &&
      cropStatesEqual(session.state, session.initial)
    ) {
      closeLegacyCropSession(session)
      settleSessionResult(session, false)
      return
    }
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    if (
      session.mode === 'recrop' &&
      isFullOriginalCropState(session.state, natural.width, natural.height)
    ) {
      const draft = createImageDraft(session.file, session.file)
      applyLegacyDraft(session, draft, token, revision)
      return
    }
    const pixels = cropStateToPixels(session.state, natural.width, natural.height)
    const rotation = session.state.rotation
    updateLegacyCrop((current) => ({
      ...current,
      applying: true,
      error: null,
    }))
    try {
      const blob = await createCroppedImageBlob(
        session.sourceUrl,
        pixels,
        rotation,
        getImageOutputType(session.file),
      )
      if (!isCurrent(token, revision)) {
        settleSessionResult(session, false)
        return
      }
      const active = legacyCropRef.current
      if (!active || active.id !== session.id) {
        settleSessionResult(session, false)
        return
      }
      const draft = createImageDraft(session.file, blob)
      applyLegacyDraft(active, draft, token, revision)
    } catch {
      if (!isCurrent(token, revision)) {
        settleSessionResult(session, false)
        return
      }
      if (legacyCropRef.current?.id !== session.id) {
        settleSessionResult(session, false)
        return
      }
      updateLegacyCrop((current) => ({
        ...current,
        applying: false,
        error: text.image.cropErrorGenerate,
      }))
      settleSessionResult(session, false)
    }
  }

  const closeLegacyCropModal = () => {
    const session = legacyCropRef.current
    if (!session) return
    beginOperation()
    closeLegacyCropSession(session, true)
    settleSessionResult(session, false)
  }

  const confirmLegacyGif = () => {
    const session = legacyGifRef.current
    if (!session) return
    if (disabledRef.current || readOnlyRef.current) return
    const token = beginOperation()
    const revision = model.getDocumentRevision()
    if (session.mode === 'replace') {
      const block = findImageBlock(session.blockId ?? '')
      if (!block || block.url !== session.expectedUrl) {
        revokeSource(session.previewUrl)
        commitLegacyGif(null)
        settleSessionResult(session, false)
        return
      }
      const draft = createImageDraft(session.file)
      model.replaceBlock({ ...block, url: draft.previewUrl })
      notifyDraft(draft)
      revokeSource(session.previewUrl)
      commitLegacyGif(null)
      model.focusBlock(block.id)
      settleSessionResult(session, true)
      return
    }
    if (!session.placementTarget) {
      revokeSource(session.previewUrl)
      commitLegacyGif(null)
      settleSessionResult(session, false)
      return
    }
    const draft = createImageDraft(session.file)
    const result = applyImagePlacement(
      model.blocksRef.current,
      [makeImageBlock(draft)],
      session.placementTarget,
    )
    if (!result) {
      releaseImageDraft(draft)
      revokeSource(session.previewUrl)
      commitLegacyGif(null)
      settleSessionResult(session, false)
      return
    }
    if (!isCurrent(token, revision)) {
      releaseImageDraft(draft)
      settleSessionResult(session, false)
      return
    }
    model.commit(result.blocks)
    model.clearBlockSelection()
    notifyDraft(draft)
    revokeSource(session.previewUrl)
    commitLegacyGif(null)
    model.focusBlock(result.firstImageId)
    settleSessionResult(session, true)
  }

  const cancelLegacyGif = () => {
    const session = legacyGifRef.current
    if (!session) return
    beginOperation()
    revokeSource(session.previewUrl)
    commitLegacyGif(null)
    if (session.mode === 'insert') restoreOrigin(session.origin)
    settleSessionResult(session, false)
  }

  const confirmRemove = () => {
    if (disabledRef.current || readOnlyRef.current || !removeBlock) return
    model.deleteToolbarBlock(removeBlock.id)
    setRemoveBlockState(null)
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
    applyInlineCrop,
    applyLegacyCrop,
    forgetDraft,
    cancelInlineCrop,
    cancelLegacyGif,
    cancelPicker,
    closeInlineCropModal,
    closeLegacyCropModal,
    confirmLegacyGif,
    confirmRemove,
    dropImageFiles,
    getDraft,
    isGifBlock,
    openInlineCropModal,
    openInsert,
    openReplace,
    pasteImageFiles,
    reportInlineCropNaturalSize,
    reportLegacyCropNaturalSize,
    resetInlineCrop,
    selectFile,
    setError,
    setRemoveBlock: setRemoveBlockState,
    startCrop,
    updateInlineCropRect,
    updateInlineCropState,
    updateLegacyCropState,
  }
}

export type EditorImageUpload = ReturnType<typeof useEditorImageUpload>
