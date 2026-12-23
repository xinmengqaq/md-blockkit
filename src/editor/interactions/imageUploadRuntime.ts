import {
  createFullCropState,
  cropStateToPixels,
  cropStatesEqual,
  isFullOriginalCropState,
  updateCropRect,
  type ImageCropState,
} from '@/images/crop/cropState'
import { createCroppedImageBlob } from '@/images/crop/cropImage'
import { createImageDraft, releaseImageDraft } from '@/images/drafts'
import type { ImageDraft } from '@/images/types'
import { createBlockByType } from '@/model/commands'
import type { ImageBlock } from '@/model/types'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'
import { text } from '@/text'

import {
  decodeImageFile,
  getImageFileTechnicalError,
  getImageOutputType,
  isGifFile,
  validateWithHost,
} from './imageFilePolicy'
import {
  applyImagePlacement,
  resolveImagePlacement,
  type ImagePlacementTarget,
} from './imagePlacement'
import {
  revokeSourceUrl,
  type ImageOperationAnchor,
  type ImageUploadContext,
  type ImageUploadRuntime,
  type InlineCropSession,
  type LegacyCropSession,
  type LegacyGifSession,
  type PickerAction,
} from './imageUploadShared'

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

const loadStaticImageFile = async (url: string): Promise<File> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error('image unavailable')
  const blob = await response.blob()
  if (!blob.type.startsWith('image/') || blob.type === 'image/gif') {
    throw new Error('unsupported image')
  }
  return new File([blob], 'content-image', { type: blob.type })
}

export const createImageUploadRuntime = (
  getContext: () => ImageUploadContext,
): ImageUploadRuntime => {
  const revokeSource = (url: string | null | undefined) =>
    revokeSourceUrl(url)

  const settleSessionResult = (
    session: { onResult?: (success: boolean) => void },
    success: boolean,
  ) => {
    const callback = session.onResult
    if (!callback) return
    session.onResult = undefined
    callback(success)
  }

  const findImageBlock = (
    ctx: ImageUploadContext,
    blockId: string,
  ): ImageBlock | undefined => {
    const block = ctx.model.blocksRef.current.find(
      (item) => item.id === blockId,
    )
    return block?.type === 'image' ? block : undefined
  }

  const makeImageBlock = (draft: ImageDraft): ImageBlock => ({
    ...(createBlockByType('image') as ImageBlock),
    url: draft.previewUrl,
    alt: '',
  })

  const releaseInternalDrafts = (drafts: ImageDraft[]) => {
    drafts.forEach((draft) => releaseImageDraft(draft))
  }

  const isCurrent = (
    ctx: ImageUploadContext,
    token: number,
    revision: number,
  ) =>
    ctx.mountedRef.current &&
    ctx.operationRef.current === token &&
    !ctx.disabledRef.current &&
    !ctx.readOnlyRef.current &&
    ctx.model.getDocumentRevision() === revision

  const isOperationTargetAlive = (
    ctx: ImageUploadContext,
    operation: IncomingOperation,
  ): boolean => {
    const blocks = ctx.model.blocksRef.current
    if (operation.kind === 'insert') {
      return resolveImagePlacement(blocks, operation.placementTarget) !== null
    }
    const block = blocks.find((item) => item.id === operation.blockId)
    return Boolean(
      block && block.type === 'image' && block.url === operation.expectedUrl,
    )
  }

  const exitInlineCrop = (
    ctx: ImageUploadContext,
    session: InlineCropSession,
  ) => {
    revokeSource(session.sourceUrl)
    if (ctx.inlineCropRef.current === session) ctx.commitInlineCrop(null)
  }

  const closeLegacyCropSession = (
    ctx: ImageUploadContext,
    session: LegacyCropSession,
    restoreOriginOnClose = false,
  ) => {
    revokeSource(session.sourceUrl)
    if (ctx.legacyCropRef.current?.id === session.id) ctx.commitLegacyCrop(null)
    if (restoreOriginOnClose && session.mode === 'insert') {
      ctx.restoreOrigin(session.origin)
    }
  }

  const openLegacyCrop = (
    ctx: ImageUploadContext,
    file: File,
    action: PickerAction,
    mode: LegacyCropSession['mode'] = action.kind,
  ): LegacyCropSession => {
    const session: LegacyCropSession = {
      id: ++ctx.sessionIdRef.current,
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
    ctx.commitLegacyCrop(session)
    return session
  }

  const openLegacyGif = (
    ctx: ImageUploadContext,
    file: File,
    action: PickerAction,
  ) => {
    const session: LegacyGifSession = {
      id: ++ctx.sessionIdRef.current,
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
    ctx.commitLegacyGif(session)
  }

  const startLegacyPick = async (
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
    ctx: ImageUploadContext,
    operation: IncomingOperation,
    files: File[],
    token: number,
    revision: number,
  ) => {
    let settled = false
    const settle = (success: boolean) => {
      if (settled) return
      settled = true
      operation.onResult?.(success)
    }
    if (!files.length || !isCurrent(ctx, token, revision)) {
      settle(false)
      return
    }
    if (!isOperationTargetAlive(ctx, operation)) {
      settle(false)
      return
    }
    const target = operation.kind === 'insert' ? operation.placementTarget : null
    const originals =
      target?.kind === 'replace-blocks'
        ? ctx.model.blocksRef.current.filter((block) =>
            target.blockIds.includes(block.id),
          )
        : []
    const incoming = operation.kind === 'replace' ? files.slice(0, 1) : files
    const anchor =
      operation.anchor ??
      (operation.kind === 'replace'
        ? { blockId: operation.blockId }
        : defaultAnchorForTarget(operation.placementTarget))
    ctx.showFeedback({
      kind: 'processing',
      message: text.image.processing,
      anchor,
    })
    const failures: string[] = []
    const successfulFiles: File[] = []
    for (const file of incoming) {
      if (!isCurrent(ctx, token, revision)) {
        settle(false)
        return
      }
      if (!isOperationTargetAlive(ctx, operation)) {
        ctx.clearFeedback()
        settle(false)
        return
      }
      const technical = getImageFileTechnicalError(file)
      if (technical) {
        failures.push(technical)
        continue
      }
      const validation = await validateWithHost(
        ctx.validateFileRef.current,
        { file, purpose: 'image', action: operation.action },
        {
          defaultReason: text.image.validationDefaultReject,
          failureReason: text.image.validationFailed,
        },
      )
      if (!isCurrent(ctx, token, revision)) {
        settle(false)
        return
      }
      if (!isOperationTargetAlive(ctx, operation)) {
        ctx.clearFeedback()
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
        if (!isCurrent(ctx, token, revision)) {
          settle(false)
          return
        }
        if (!isOperationTargetAlive(ctx, operation)) {
          ctx.clearFeedback()
          settle(false)
          return
        }
        failures.push(text.image.decodeFailed)
        continue
      }
      if (!isCurrent(ctx, token, revision)) {
        settle(false)
        return
      }
      if (!isOperationTargetAlive(ctx, operation)) {
        ctx.clearFeedback()
        settle(false)
        return
      }
      successfulFiles.push(file)
    }
    if (!isCurrent(ctx, token, revision)) {
      settle(false)
      return
    }
    if (
      !isOperationTargetAlive(ctx, operation) ||
      originals.some(
        (block) => !ctx.model.blocksRef.current.includes(block),
      )
    ) {
      ctx.clearFeedback()
      settle(false)
      return
    }

    if (!successfulFiles.length) {
      if (failures.length) {
        const message = [...new Set(failures)].join('；')
        ctx.showFeedback({ kind: 'error', message, anchor }, true)
        if (operation.kind === 'insert' && operation.origin) {
          ctx.restoreOrigin(operation.origin)
        }
      } else {
        ctx.clearFeedback()
      }
      settle(false)
      return
    }

    const drafts: ImageDraft[] = []
    try {
      for (const file of successfulFiles) drafts.push(createImageDraft(file))
    } catch {
      releaseInternalDrafts(drafts)
      ctx.showFeedback(
        { kind: 'error', message: text.image.cropErrorPrepare, anchor },
        true,
      )
      settle(false)
      return
    }
    if (operation.kind === 'insert') {
      const imageBlocks = drafts.map((draft) => makeImageBlock(draft))
      const result = applyImagePlacement(
        ctx.model.blocksRef.current,
        imageBlocks,
        operation.placementTarget,
      )
      if (!result) {
        releaseInternalDrafts(drafts)
        if (isCurrent(ctx, token, revision)) ctx.clearFeedback()
        settle(false)
        return
      }
      ctx.model.commit(result.blocks)
      ctx.model.clearBlockSelection()
      drafts.forEach((draft) => ctx.notifyDraft(draft))
      ctx.model.focusBlock(result.firstImageId)
      if (failures.length) {
        ctx.showFeedback(
          {
            kind: 'error',
            message: [...new Set(failures)].join('；'),
            anchor,
          },
          true,
        )
      } else {
        ctx.clearFeedback()
      }
      settle(true)
      return
    }

    const draft = drafts[0]
    const block = findImageBlock(ctx, operation.blockId)
    if (!block || block.url !== operation.expectedUrl) {
      releaseInternalDrafts(drafts)
      if (isCurrent(ctx, token, revision)) ctx.clearFeedback()
      settle(false)
      return
    }
    ctx.model.replaceBlock({ ...block, url: draft.previewUrl })
    ctx.notifyDraft(draft)
    ctx.model.focusBlock(block.id)
    if (failures.length) {
      ctx.showFeedback(
        {
          kind: 'error',
          message: [...new Set(failures)].join('；'),
          anchor,
        },
        true,
      )
    } else {
      ctx.clearFeedback()
    }
    settle(true)
  }

  const resolveCropSource = async (
    ctx: ImageUploadContext,
    block: ImageBlock,
  ): Promise<{ file: File; remoteOnly: boolean } | null> => {
    if (ctx.isGifBlock(block) || !block.url) return null
    const draft = ctx.getDraft(block.url)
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

  const startInlineCrop = async (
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

  const startLegacyRecrop = async (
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

  const reportInlineCropNaturalSize = (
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

  const updateInlineCropState = (
    ctx: ImageUploadContext,
    blockId: string,
    state: ImageCropState,
  ) => {
    ctx.updateInlineCrop(blockId, (current) =>
      current.applying ? current : { ...current, state },
    )
  }

  const updateInlineCropRect = (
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

  const resetInlineCrop = (ctx: ImageUploadContext, blockId: string) => {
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

  const openInlineCropModal = (ctx: ImageUploadContext, blockId: string) => {
    ctx.updateInlineCrop(blockId, (current) =>
      current.applying ? current : { ...current, modalOpen: true },
    )
  }

  const closeInlineCropModal = (ctx: ImageUploadContext, blockId: string) => {
    ctx.updateInlineCrop(blockId, (current) => ({
      ...current,
      modalOpen: false,
    }))
  }

  const cancelInlineCrop = (ctx: ImageUploadContext, blockId?: string) => {
    const current = ctx.inlineCropRef.current
    if (!current) return
    if (blockId && current.blockId !== blockId) return
    ctx.beginOperation()
    const active = ctx.inlineCropRef.current
    if (active) exitInlineCrop(ctx, active)
  }

  const applyInlineCrop = async (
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

  const updateLegacyCropState = (
    ctx: ImageUploadContext,
    state: ImageCropState,
  ) => {
    ctx.updateLegacyCrop((current) =>
      current.applying ? current : { ...current, state },
    )
  }

  const reportLegacyCropNaturalSize = (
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
      ctx.model.commit(result.blocks)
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

  const applyLegacyCrop = async (ctx: ImageUploadContext) => {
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

  const closeLegacyCropModal = (ctx: ImageUploadContext) => {
    const session = ctx.legacyCropRef.current
    if (!session) return
    ctx.beginOperation()
    closeLegacyCropSession(ctx, session, true)
    settleSessionResult(session, false)
  }

  const confirmLegacyGif = (ctx: ImageUploadContext) => {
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
    ctx.model.commit(result.blocks)
    ctx.model.clearBlockSelection()
    ctx.notifyDraft(draft)
    revokeSource(session.previewUrl)
    ctx.commitLegacyGif(null)
    ctx.model.focusBlock(result.firstImageId)
    settleSessionResult(session, true)
  }

  const cancelLegacyGif = (ctx: ImageUploadContext) => {
    const session = ctx.legacyGifRef.current
    if (!session) return
    ctx.beginOperation()
    revokeSource(session.previewUrl)
    ctx.commitLegacyGif(null)
    if (session.mode === 'insert') ctx.restoreOrigin(session.origin)
    settleSessionResult(session, false)
  }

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
