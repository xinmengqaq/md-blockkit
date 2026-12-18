import {
  createParagraphBlock,
  getPlainTextFromHtml,
  isBlockEmpty,
} from '@/model/blockModel'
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

export const resolveImagePlacement = (
  blocks: EditorBlock[],
  target: ImagePlacementTarget,
) => {
  const indexOf = (id: string) => blocks.findIndex((block) => block.id === id)
  const at = (index: number, count = 0) =>
    index < 0
      ? null
      : (images: ImageBlock[]) => [
          ...blocks.slice(0, index),
          ...images,
          ...blocks.slice(index + count),
        ]
  if (target.kind === 'replace-blocks') {
    const ids = new Set(target.blockIds)
    const selected = blocks.filter((block) => ids.has(block.id))
    if (!selected.length || selected.length !== ids.size) return null
    const index = blocks.indexOf(selected[0])
    return (images: ImageBlock[]) => [
      ...blocks.slice(0, index),
      ...images,
      ...blocks.slice(index).filter((block) => !ids.has(block.id)),
    ]
  }
  if (target.kind === 'boundary') {
    if (target.replaceBlockId) {
      const index = indexOf(target.replaceBlockId)
      const block = blocks[index]
      if (
        block?.type !== 'paragraph' ||
        !isBlockEmpty(block) ||
        (target.replaceExpectedHtml !== undefined &&
          target.replaceExpectedHtml !== block.html)
      )
        return null
      return at(index, 1)
    }
    if (target.prevId) {
      const index = indexOf(target.prevId)
      if (
        index < 0 ||
        (target.nextId && blocks[index + 1]?.id !== target.nextId)
      )
        return null
      return at(index + 1)
    }
    if (target.nextId) return at(indexOf(target.nextId))
    return blocks.length ? null : at(0)
  }
  const index = indexOf(target.blockId)
  const block = blocks[index]
  if (!block) return null
  if (target.kind === 'block') {
    if (block.type === 'paragraph' && isBlockEmpty(block)) return at(index, 1)
    return at(target.position === 'before' ? index : index + 1)
  }
  if (block.type !== target.expectedType || block.html !== target.expectedHtml)
    return null
  if (isBlockEmpty(block)) return at(index, 1)
  return (images: ImageBlock[]) => {
    const before = hasHtmlContent(target.beforeHtml)
    const after = hasHtmlContent(target.afterHtml)
    return [
      ...blocks.slice(0, index),
      ...(before ? [{ ...block, html: target.beforeHtml }] : []),
      ...images,
      ...(after
        ? [
            before
              ? createParagraphBlock(target.afterHtml)
              : { ...block, html: target.afterHtml },
          ]
        : []),
      ...blocks.slice(index + 1),
    ]
  }
}

export const applyImagePlacement = (
  blocks: EditorBlock[],
  images: ImageBlock[],
  target: ImagePlacementTarget,
): ImagePlacementResult | null => {
  if (!images.length) return null
  const place = resolveImagePlacement(blocks, target)
  return place ? { blocks: place(images), firstImageId: images[0].id } : null
}
