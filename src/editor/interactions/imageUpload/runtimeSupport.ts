import { createFullCropState } from '@/images/crop/cropState'
import { releaseImageDraft } from '@/images/drafts'
import type { ImageDraft } from '@/images/types'
import { createBlockByType } from '@/model/commands'
import type { HistoryCommitOptions } from '@/model/history'
import type { ImageBlock } from '@/model/types'
import type { BlockFocusSnapshot } from '../../selection/useBlockFocus'
import {
  resolveImagePlacement,
  type ImagePlacementTarget,
} from '../imagePlacement'
import {
  revokeSourceUrl,
  type ImageOperationAnchor,
  type ImageUploadContext,
  type InlineCropSession,
  type LegacyCropSession,
  type LegacyGifSession,
  type PickerAction,
} from '../imageUploadShared'

export type IncomingOperation =
  | {
      kind: 'insert'
      placementTarget: ImagePlacementTarget
      origin?: BlockFocusSnapshot | null
      history?: HistoryCommitOptions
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

export const revokeSource = (url: string | null | undefined) =>
  revokeSourceUrl(url)

export const settleSessionResult = (
  session: { onResult?: (success: boolean) => void },
  success: boolean,
) => {
  const callback = session.onResult
  if (!callback) return
  session.onResult = undefined
  callback(success)
}

export const findImageBlock = (
  ctx: ImageUploadContext,
  blockId: string,
): ImageBlock | undefined => {
  const block = ctx.model.blocksRef.current.find(
    (item) => item.id === blockId,
  )
  return block?.type === 'image' ? block : undefined
}

export const makeImageBlock = (draft: ImageDraft): ImageBlock => ({
  ...(createBlockByType('image') as ImageBlock),
  url: draft.previewUrl,
  alt: '',
})

export const releaseInternalDrafts = (drafts: ImageDraft[]) => {
  drafts.forEach((draft) => releaseImageDraft(draft))
}

export const isCurrent = (
  ctx: ImageUploadContext,
  token: number,
  revision: number,
) =>
  ctx.mountedRef.current &&
  ctx.operationRef.current === token &&
  !ctx.disabledRef.current &&
  !ctx.readOnlyRef.current &&
  ctx.model.getDocumentRevision() === revision

export const isOperationTargetAlive = (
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

export const exitInlineCrop = (
  ctx: ImageUploadContext,
  session: InlineCropSession,
) => {
  revokeSource(session.sourceUrl)
  if (ctx.inlineCropRef.current === session) ctx.commitInlineCrop(null)
}

export const closeLegacyCropSession = (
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

export const openLegacyCrop = (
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
    history: action.kind === 'insert' ? action.history : undefined,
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

export const openLegacyGif = (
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
    history: action.kind === 'insert' ? action.history : undefined,
    blockId: action.kind === 'replace' ? action.blockId : undefined,
    expectedUrl: action.kind === 'replace' ? action.expectedUrl : undefined,
    origin: action.kind === 'insert' ? action.origin : undefined,
    onResult: action.onResult,
  }
  ctx.commitLegacyGif(session)
}

export const defaultAnchorForTarget = (
  target: ImagePlacementTarget,
): ImageOperationAnchor => {
  if (target.kind === 'block') return { blockId: target.blockId }
  if (target.kind === 'empty-block') return { blockId: target.blockId }
  if (target.kind === 'text-split') return { blockId: target.blockId }
  if (target.kind === 'replace-blocks') {
    return { blockId: target.blockIds[0] }
  }
  return {
    blockId:
      target.replaceBlockId ?? target.nextId ?? target.prevId ?? undefined,
  }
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

export const resolveCropSource = async (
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
