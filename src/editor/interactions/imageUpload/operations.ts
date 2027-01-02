import { createImageDraft } from '@/images/drafts'
import type { ImageDraft } from '@/images/types'
import { text } from '@/text'

import {
  decodeImageFile,
  getImageFileTechnicalError,
  validateWithHost,
} from '../imageFilePolicy'
import {
  applyImagePlacement,
} from '../imagePlacement'
import type { ImageUploadContext } from '../imageUploadShared'
import {
  defaultAnchorForTarget,
  findImageBlock,
  type IncomingOperation,
  isCurrent,
  isOperationTargetAlive,
  makeImageBlock,
  releaseInternalDrafts,
} from './runtimeSupport'

export const runOperation = async (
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
    ctx.model.commit(result.blocks, operation.history)
    if (operation.history?.historyKey) ctx.model.breakHistoryGroup()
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
