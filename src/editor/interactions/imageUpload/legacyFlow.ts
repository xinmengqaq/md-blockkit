import {
  createFullCropState,
  cropStateToPixels,
  cropStatesEqual,
  isFullOriginalCropState,
  type ImageCropState,
} from '@/images/crop/cropState'
import { createCroppedImageBlob } from '@/images/crop/cropImage'
import { createImageDraft, releaseImageDraft } from '@/images/drafts'
import type { ImageDraft } from '@/images/types'
import type { ImageBlock } from '@/model/types'
import { text } from '@/text'

import {
  getImageFileTechnicalError,
  getImageOutputType,
  isGifFile,
  validateWithHost,
} from '../imageFilePolicy'
import { applyImagePlacement } from '../imagePlacement'
import type {
  ImageUploadContext,
  LegacyCropSession,
  PickerAction,
} from '../imageUploadShared'
import {
  closeLegacyCropSession,
  findImageBlock,
  isCurrent,
  makeImageBlock,
  openLegacyCrop,
  openLegacyGif,
  resolveCropSource,
  revokeSource,
  settleSessionResult,
} from './runtimeSupport'

export const startLegacyPick = async (
  ctx: ImageUploadContext,
  file: File,
  action: PickerAction,
  token: number,
  revision: number,
) => {
  if (!isCurrent(ctx, token, revision)) {
    action.onResult?.(false)
    return
  }
  const technical = getImageFileTechnicalError(file)
  if (technical) {
    ctx.setErrorState(technical)
    if (action.kind === 'insert') ctx.restoreOrigin(action.origin)
    action.onResult?.(false)
    return
  }
  const openLegacySession = () => {
    if (!isCurrent(ctx, token, revision)) {
      action.onResult?.(false)
      return
    }
    if (action.kind === 'replace') {
      const block = findImageBlock(ctx, action.blockId)
      if (!block || block.url !== action.expectedUrl) {
        action.onResult?.(false)
        return
      }
    }
    if (isGifFile(file)) {
      openLegacyGif(ctx, file, action)
    } else {
      openLegacyCrop(ctx, file, action)
    }
  }
  if (!ctx.validateFileRef.current) {
    openLegacySession()
    return
  }
  const validation = await validateWithHost(
    ctx.validateFileRef.current,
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
  if (!isCurrent(ctx, token, revision)) {
    action.onResult?.(false)
    return
  }
  if (!validation.allowed) {
    ctx.setErrorState(validation.reason)
    if (action.kind === 'insert') ctx.restoreOrigin(action.origin)
    action.onResult?.(false)
    return
  }
  openLegacySession()
}

export const startLegacyRecrop = async (
  ctx: ImageUploadContext,
  block: ImageBlock,
  token: number,
  revision: number,
) => {
  if (!isCurrent(ctx, token, revision) || ctx.isGifBlock(block)) {
    return
  }
  ctx.clearFeedback()
  ctx.setErrorState(null)
  ctx.setPreparingCrop(true)
  try {
    const resolved = await resolveCropSource(ctx, block)
    if (!isCurrent(ctx, token, revision)) return
    if (!resolved) {
      ctx.setErrorState(text.image.cropErrorLoad)
      return
    }
    const current = findImageBlock(ctx, block.id)
    if (!current || current.url !== block.url) return
    const remembered = ctx.cropMemoryRef.current.get(block.url)
    const state = remembered ? remembered.state : createFullCropState()
    const session: LegacyCropSession = {
      id: ++ctx.sessionIdRef.current,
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
    ctx.commitLegacyCrop(session)
  } finally {
    if (ctx.mountedRef.current && token === ctx.operationRef.current) {
      ctx.setPreparingCrop(false)
    }
  }
}

export const updateLegacyCropState = (
  ctx: ImageUploadContext,
  state: ImageCropState,
) => {
  ctx.updateLegacyCrop((current) =>
    current.applying ? current : { ...current, state },
  )
}

export const reportLegacyCropNaturalSize = (
  ctx: ImageUploadContext,
  size: { width: number; height: number },
) => {
  ctx.updateLegacyCrop((current) => {
    let next: LegacyCropSession = { ...current, naturalSize: size }
    if (size.width > 0 && size.height > 0 && next.state.aspect === null) {
      next = {
        ...next,
        state: { ...next.state, aspect: size.width / size.height },
      }
    }
    if (next.mode === 'recrop' && next.initial === null) {
      next = {
        ...next,
        initial: createFullCropState(size.width, size.height),
      }
    }
    return next
  })
}

const applyLegacyDraft = (
  ctx: ImageUploadContext,
  session: LegacyCropSession,
  draft: ImageDraft,
  token: number,
  revision: number,
) => {
  if (!isCurrent(ctx, token, revision)) {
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
      ctx.model.blocksRef.current,
      [makeImageBlock(draft)],
      session.placementTarget,
    )
    if (!result) {
      releaseImageDraft(draft)
      closeLegacyCropSession(ctx, session)
      settleSessionResult(session, false)
      return
    }
    ctx.model.commit(result.blocks, session.history)
    if (session.history?.historyKey) ctx.model.breakHistoryGroup()
    ctx.model.clearBlockSelection()
    ctx.notifyDraft(draft)
    closeLegacyCropSession(ctx, session)
    ctx.model.focusBlock(result.firstImageId)
    settleSessionResult(session, true)
    return
  }
  const block = findImageBlock(ctx, session.blockId ?? '')
  if (!block || block.url !== session.expectedUrl) {
    releaseImageDraft(draft)
    closeLegacyCropSession(ctx, session)
    settleSessionResult(session, false)
    return
  }
  ctx.model.replaceBlock({ ...block, url: draft.previewUrl })
  ctx.notifyDraft(draft)
  if (session.mode === 'recrop' && session.naturalSize) {
    ctx.cropMemoryRef.current.set(draft.previewUrl, {
      state: session.state,
      naturalSize: session.naturalSize,
    })
  }
  closeLegacyCropSession(ctx, session)
  ctx.model.focusBlock(block.id)
  settleSessionResult(session, true)
}

export const applyLegacyCrop = async (ctx: ImageUploadContext) => {
  const session = ctx.legacyCropRef.current
  if (!session || session.applying) return
  if (ctx.disabledRef.current || ctx.readOnlyRef.current) return
  const natural = session.naturalSize
  if (!natural || session.state.aspect === null) {
    ctx.updateLegacyCrop((current) => ({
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
    closeLegacyCropSession(ctx, session)
    settleSessionResult(session, false)
    return
  }
  const token = ctx.beginOperation()
  const revision = ctx.model.getDocumentRevision()
  if (
    session.mode === 'recrop' &&
    isFullOriginalCropState(session.state, natural.width, natural.height)
  ) {
    const draft = createImageDraft(session.file, session.file)
    applyLegacyDraft(ctx, session, draft, token, revision)
    return
  }
  const pixels = cropStateToPixels(
    session.state,
    natural.width,
    natural.height,
  )
  const rotation = session.state.rotation
  ctx.updateLegacyCrop((current) => ({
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
    if (!isCurrent(ctx, token, revision)) {
      settleSessionResult(session, false)
      return
    }
    const active = ctx.legacyCropRef.current
    if (!active || active.id !== session.id) {
      settleSessionResult(session, false)
      return
    }
    const draft = createImageDraft(session.file, blob)
    applyLegacyDraft(ctx, active, draft, token, revision)
  } catch {
    if (!isCurrent(ctx, token, revision)) {
      settleSessionResult(session, false)
      return
    }
    if (ctx.legacyCropRef.current?.id !== session.id) {
      settleSessionResult(session, false)
      return
    }
    ctx.updateLegacyCrop((current) => ({
      ...current,
      applying: false,
      error: text.image.cropErrorGenerate,
    }))
    settleSessionResult(session, false)
  }
}

export const closeLegacyCropModal = (ctx: ImageUploadContext) => {
  const session = ctx.legacyCropRef.current
  if (!session) return
  ctx.beginOperation()
  closeLegacyCropSession(ctx, session, true)
  settleSessionResult(session, false)
}

export const confirmLegacyGif = (ctx: ImageUploadContext) => {
  const session = ctx.legacyGifRef.current
  if (!session) return
  if (ctx.disabledRef.current || ctx.readOnlyRef.current) return
  const token = ctx.beginOperation()
  const revision = ctx.model.getDocumentRevision()
  if (session.mode === 'replace') {
    const block = findImageBlock(ctx, session.blockId ?? '')
    if (!block || block.url !== session.expectedUrl) {
      revokeSource(session.previewUrl)
      ctx.commitLegacyGif(null)
      settleSessionResult(session, false)
      return
    }
    const draft = createImageDraft(session.file)
    ctx.model.replaceBlock({ ...block, url: draft.previewUrl })
    ctx.notifyDraft(draft)
    revokeSource(session.previewUrl)
    ctx.commitLegacyGif(null)
    ctx.model.focusBlock(block.id)
    settleSessionResult(session, true)
    return
  }
  if (!session.placementTarget) {
    revokeSource(session.previewUrl)
    ctx.commitLegacyGif(null)
    settleSessionResult(session, false)
    return
  }
  const draft = createImageDraft(session.file)
  const result = applyImagePlacement(
    ctx.model.blocksRef.current,
    [makeImageBlock(draft)],
    session.placementTarget,
  )
  if (!result) {
    releaseImageDraft(draft)
    revokeSource(session.previewUrl)
    ctx.commitLegacyGif(null)
    settleSessionResult(session, false)
    return
  }
  if (!isCurrent(ctx, token, revision)) {
    releaseImageDraft(draft)
    settleSessionResult(session, false)
    return
  }
  ctx.model.commit(result.blocks, session.history)
  if (session.history?.historyKey) ctx.model.breakHistoryGroup()
  ctx.model.clearBlockSelection()
  ctx.notifyDraft(draft)
  revokeSource(session.previewUrl)
  ctx.commitLegacyGif(null)
  ctx.model.focusBlock(result.firstImageId)
  settleSessionResult(session, true)
}

export const cancelLegacyGif = (ctx: ImageUploadContext) => {
  const session = ctx.legacyGifRef.current
  if (!session) return
  ctx.beginOperation()
  revokeSource(session.previewUrl)
  ctx.commitLegacyGif(null)
  if (session.mode === 'insert') ctx.restoreOrigin(session.origin)
  settleSessionResult(session, false)
}
