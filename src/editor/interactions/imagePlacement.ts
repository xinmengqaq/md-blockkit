import { createParagraphBlock, getPlainTextFromHtml, isBlockEmpty } from '@/model/blockModel'
import type { EditorBlock, ImageBlock, TextBlock } from '@/model/types'

export type ImagePlacementTarget =
  | {
      kind: 'block'
      blockId: string
      position: 'before' | 'after'
    }
  | {
      kind: 'text-split'
      blockId: string
      beforeHtml: string
      afterHtml: string
      expectedHtml: string
      expectedType: 'paragraph' | 'heading' | 'quote'
    }
  | {
      kind: 'replace-blocks'
      blockIds: string[]
    }
  | {
      kind: 'boundary'
      boundary: number
      prevId: string | null
      nextId: string | null
      replaceBlockId?: string
      replaceExpectedHtml?: string
    }

export type ImagePlacementResult = {
  blocks: EditorBlock[]
  firstImageId: string
}

const hasHtmlContent = (html: string) =>
  html.length > 0 && getPlainTextFromHtml(html).length > 0

export const isEditableTextBlock = (
  block: EditorBlock | undefined,
): block is TextBlock | Extract<EditorBlock, { type: 'heading' }> =>
  Boolean(
    block &&
      (block.type === 'paragraph' ||
        block.type === 'heading' ||
        block.type === 'quote'),
  )

export const applyImagePlacement = (
  blocks: EditorBlock[],
  images: ImageBlock[],
  target: ImagePlacementTarget,
): ImagePlacementResult | null => {
  if (!images.length) return null
  const firstImageId = images[0].id

  if (target.kind === 'block') {
    const index = blocks.findIndex((block) => block.id === target.blockId)
    if (index < 0) return null
    const block = blocks[index]
    if (block.type === 'paragraph' && isBlockEmpty(block)) {
      return {
        blocks: [...blocks.slice(0, index), ...images, ...blocks.slice(index + 1)],
        firstImageId,
      }
    }
    const insertIndex = target.position === 'before' ? index : index + 1
    return {
      blocks: [
        ...blocks.slice(0, insertIndex),
        ...images,
        ...blocks.slice(insertIndex),
      ],
      firstImageId,
    }
  }

  if (target.kind === 'text-split') {
    const index = blocks.findIndex((block) => block.id === target.blockId)
    const block = blocks[index]
    if (
      index < 0 ||
      !block ||
      block.type !== target.expectedType ||
      isEditableTextBlock(block) === false ||
      block.html !== target.expectedHtml
    ) {
      return null
    }
    if (isBlockEmpty(block)) {
      return {
        blocks: [...blocks.slice(0, index), ...images, ...blocks.slice(index + 1)],
        firstImageId,
      }
    }
    const beforePresent = hasHtmlContent(target.beforeHtml)
    const afterPresent = hasHtmlContent(target.afterHtml)
    let replacement: EditorBlock[]
    if (beforePresent && afterPresent) {
      replacement = [
        { ...block, html: target.beforeHtml },
        ...images,
        { ...createParagraphBlock(target.afterHtml) },
      ]
    } else if (beforePresent) {
      replacement = [{ ...block, html: target.beforeHtml }, ...images]
    } else if (afterPresent) {
      replacement = [...images, { ...block, html: target.afterHtml }]
    } else {
      replacement = [...images]
    }
    return {
      blocks: [...blocks.slice(0, index), ...replacement, ...blocks.slice(index + 1)],
      firstImageId,
    }
  }

  if (target.kind === 'replace-blocks') {
    if (!target.blockIds.length) return null
    const existingIds = new Set(blocks.map((block) => block.id))
    if (target.blockIds.some((id) => !existingIds.has(id))) return null
    const selected = new Set(target.blockIds)
    const firstIndex = blocks.findIndex((block) => selected.has(block.id))
    if (firstIndex < 0) return null
    const remaining = blocks.filter((block) => !selected.has(block.id))
    const insertIndex = blocks
      .slice(0, firstIndex)
      .filter((block) => !selected.has(block.id)).length
    return {
      blocks: [
        ...remaining.slice(0, insertIndex),
        ...images,
        ...remaining.slice(insertIndex),
      ],
      firstImageId,
    }
  }

  // boundary
  if (target.replaceBlockId) {
    const index = blocks.findIndex((block) => block.id === target.replaceBlockId)
    if (index < 0) return null
    const block = blocks[index]
    if (
      !block ||
      block.type !== 'paragraph' ||
      !isBlockEmpty(block) ||
      (target.replaceExpectedHtml !== undefined &&
        block.html !== target.replaceExpectedHtml)
    ) {
      return null
    }
    return {
      blocks: [...blocks.slice(0, index), ...images, ...blocks.slice(index + 1)],
      firstImageId,
    }
  }

  if (target.prevId) {
    const index = blocks.findIndex((block) => block.id === target.prevId)
    if (index < 0) return null
    return {
      blocks: [...blocks.slice(0, index + 1), ...images, ...blocks.slice(index + 1)],
      firstImageId,
    }
  }

  if (target.nextId) {
    const index = blocks.findIndex((block) => block.id === target.nextId)
    if (index < 0) return null
    return {
      blocks: [...blocks.slice(0, index), ...images, ...blocks.slice(index)],
      firstImageId,
    }
  }

  if (blocks.length === 0) {
    return { blocks: [...images], firstImageId }
  }
  return null
}
