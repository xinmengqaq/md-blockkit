import {
  createFullCropState,
  cropStateToPixels,
  cropStatesEqual,
  isFullOriginalCropState,
  updateCropRect,
  type ImageCropState,
} from '@/images/crop/cropState'
import { createCroppedImageBlob } from '@/images/crop/cropImage'
import { createImageDraft } from '@/images/drafts'
import type { ImageBlock } from '@/model/types'
import { text } from '@/text'

import { getImageOutputType } from '../imageFilePolicy'
import type {
  ImageUploadContext,
  InlineCropSession,
} from '../imageUploadShared'
import {
  exitInlineCrop,
  findImageBlock,
  isCurrent,
  resolveCropSource,
  revokeSource,
} from './runtimeSupport'

export const startInlineCrop = async (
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
    const initial = remembered ? remembered.state : createFullCropState()
    const sourceUrl = URL.createObjectURL(resolved.file)
    const previous = ctx.inlineCropRef.current
    if (previous) revokeSource(previous.sourceUrl)
    ctx.commitInlineCrop({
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
    if (ctx.mountedRef.current && token === ctx.operationRef.current) {
      ctx.setPreparingCrop(false)
    }
  }
}

export const reportInlineCropNaturalSize = (
  ctx: ImageUploadContext,
  blockId: string,
  size: { width: number; height: number },
) => {
  ctx.updateInlineCrop(blockId, (current) => {
    let next: InlineCropSession = { ...current, naturalSize: size }
    if (size.width > 0 && size.height > 0) {
      if (next.state.aspect === null) {
        next = {
          ...next,
          state: createFullCropState(size.width, size.height),
        }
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

export const updateInlineCropState = (
  ctx: ImageUploadContext,
  blockId: string,
  state: ImageCropState,
) => {
  ctx.updateInlineCrop(blockId, (current) =>
    current.applying ? current : { ...current, state },
  )
}

export const updateInlineCropRect = (
  ctx: ImageUploadContext,
  blockId: string,
  rect: ImageCropState['rect'],
) => {
  ctx.updateInlineCrop(blockId, (current) => {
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

export const resetInlineCrop = (ctx: ImageUploadContext, blockId: string) => {
  ctx.updateInlineCrop(blockId, (current) => {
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

export const openInlineCropModal = (
  ctx: ImageUploadContext,
  blockId: string,
) => {
  ctx.updateInlineCrop(blockId, (current) =>
    current.applying ? current : { ...current, modalOpen: true },
  )
}

export const closeInlineCropModal = (
  ctx: ImageUploadContext,
  blockId: string,
) => {
  ctx.updateInlineCrop(blockId, (current) => ({
    ...current,
    modalOpen: false,
  }))
}

export const cancelInlineCrop = (
  ctx: ImageUploadContext,
  blockId?: string,
) => {
  const current = ctx.inlineCropRef.current
  if (!current) return
  if (blockId && current.blockId !== blockId) return
  ctx.beginOperation()
  const active = ctx.inlineCropRef.current
  if (active) exitInlineCrop(ctx, active)
}

export const applyInlineCrop = async (
  ctx: ImageUploadContext,
  blockId: string,
) => {
  const current = ctx.inlineCropRef.current
  if (!current || current.blockId !== blockId || current.applying) return
  if (ctx.disabledRef.current || ctx.readOnlyRef.current) return
  const natural = current.naturalSize
  if (!natural || current.state.aspect === null) {
    ctx.updateInlineCrop(blockId, (session) => ({
      ...session,
      error: text.image.cropErrorPrepare,
    }))
    return
  }
  if (cropStatesEqual(current.state, current.initial)) {
    exitInlineCrop(ctx, current)
    ctx.model.focusBlock(current.blockId)
    return
  }
  const token = ctx.beginOperation()
  const revision = ctx.model.getDocumentRevision()
  const blockUrl = current.blockUrl

  if (isFullOriginalCropState(current.state, natural.width, natural.height)) {
    const block = findImageBlock(ctx, current.blockId)
    if (!block || block.url !== blockUrl) {
      exitInlineCrop(ctx, current)
      return
    }
    const draft = createImageDraft(current.sourceFile, current.sourceFile)
    ctx.model.replaceBlock({ ...block, url: draft.previewUrl })
    ctx.notifyDraft(draft)
    ctx.cropMemoryRef.current.set(draft.previewUrl, {
      state: current.state,
      naturalSize: natural,
    })
    exitInlineCrop(ctx, current)
    ctx.model.focusBlock(block.id)
    return
  }

  const sourceUrl = current.sourceUrl
  const pixels = cropStateToPixels(
    current.state,
    natural.width,
    natural.height,
  )
  const rotation = current.state.rotation
  ctx.updateInlineCrop(blockId, (session) => ({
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
    if (!isCurrent(ctx, token, revision)) return
    const active = ctx.inlineCropRef.current
    if (
      !active ||
      active.blockId !== blockId ||
      active.blockUrl !== blockUrl ||
      active.sourceUrl !== sourceUrl
    ) {
      return
    }
    const block = findImageBlock(ctx, blockId)
    if (!block || block.url !== blockUrl) {
      exitInlineCrop(ctx, active)
      return
    }
    const draft = createImageDraft(current.sourceFile, blob)
    ctx.model.replaceBlock({ ...block, url: draft.previewUrl })
    ctx.notifyDraft(draft)
    ctx.cropMemoryRef.current.set(draft.previewUrl, {
      state: active.state,
      naturalSize: natural,
    })
    exitInlineCrop(ctx, active)
    ctx.model.focusBlock(block.id)
  } catch {
    if (!isCurrent(ctx, token, revision)) return
    const active = ctx.inlineCropRef.current
    if (
      !active ||
      active.blockId !== blockId ||
      active.sourceUrl !== sourceUrl
    ) {
      return
    }
    ctx.updateInlineCrop(blockId, (session) => ({
      ...session,
      applying: false,
      error: text.image.cropErrorGenerate,
    }))
  }
}
