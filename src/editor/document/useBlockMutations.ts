import { useCallback, type MutableRefObject } from 'react'

import { createParagraphBlock } from '@/model/blockModel'
import {
  convertBlockType,
  createBlockByType,
  duplicateBlock,
  exitListItem,
  insertBlockAfter,
  moveBlock,
  removeBlock,
  updateBlock,
} from '@/model/commands'
import type { HistoryCommitOptions } from '@/model/history'
import type { BlockTypeChoice, EditorBlock, ImageBlock } from '@/model/types'

type BlockMutationOptions = {
  // 快捷语法用触发文字换类型，转换完成后丢弃触发文字
  resetContent?: boolean
}

type BlockMutationDeps = {
  blocksRef: MutableRefObject<EditorBlock[]>
  commit: (next: EditorBlock[], options?: HistoryCommitOptions) => void
  focusBlock: (blockId: string) => void
  insertAfterId: string | null
  setInsertAfterId: (blockId: string | null) => void
}

export const useBlockMutations = ({
  blocksRef,
  commit,
  focusBlock,
  insertAfterId,
  setInsertAfterId,
}: BlockMutationDeps) => {
  const replaceBlock = useCallback(
    (block: EditorBlock, options?: HistoryCommitOptions) =>
      commit(updateBlock(blocksRef.current, block.id, block), options),
    [blocksRef, commit],
  )

  const insertBlock = useCallback(
    (choice: BlockTypeChoice) => {
      if (!insertAfterId) return
      let block = createBlockByType(choice.type)
      if (block.type === 'heading' && choice.level) {
        block = { ...block, level: choice.level }
      }
      commit(insertBlockAfter(blocksRef.current, insertAfterId, block))
      setInsertAfterId(null)
      focusBlock(block.id)
    },
    [blocksRef, commit, focusBlock, insertAfterId, setInsertAfterId],
  )

  const insertToolbarBlock = useCallback(
    (blockId: string, type: EditorBlock['type']) => {
      const block = createBlockByType(type)
      commit(insertBlockAfter(blocksRef.current, blockId, block))
      focusBlock(block.id)
    },
    [blocksRef, commit, focusBlock],
  )

  const insertImageBlock = useCallback(
    (url: string, alt = '', afterId?: string) => {
      const image = {
        ...createBlockByType('image'),
        url,
        alt,
      } as ImageBlock
      const current = blocksRef.current
      const anchorId = afterId ?? current.at(-1)?.id
      const next = anchorId
        ? insertBlockAfter(current, anchorId, image)
        : [image]
      commit(next)
      setInsertAfterId(null)
    },
    [blocksRef, commit, setInsertAfterId],
  )

  const convertBlock = useCallback(
    (
      blockId: string,
      choice: BlockTypeChoice,
      options?: BlockMutationOptions,
    ) => {
      let next = convertBlockType(blocksRef.current, blockId, choice.type)
      if (choice.type === 'heading' && choice.level) {
        next = updateBlock(next, blockId, { level: choice.level })
      }
      if (options?.resetContent) {
        if (choice.type === 'heading') {
          next = updateBlock(next, blockId, { html: '' })
        } else if (choice.type !== 'divider') {
          next = updateBlock(next, blockId, { html: '', code: '' })
        }
      }
      commit(next)
      focusBlock(blockId)
    },
    [blocksRef, commit, focusBlock],
  )

  const moveToolbarBlock = useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      commit(moveBlock(blocksRef.current, blockId, direction))
      focusBlock(blockId)
    },
    [blocksRef, commit, focusBlock],
  )

  const duplicateToolbarBlock = useCallback(
    (blockId: string) => {
      commit(duplicateBlock(blocksRef.current, blockId))
      focusBlock(blockId)
    },
    [blocksRef, commit, focusBlock],
  )

  const deleteToolbarBlock = useCallback(
    (blockId: string) => {
      const current = blocksRef.current
      const index = current.findIndex((block) => block.id === blockId)
      const focusId = current[index + 1]?.id ?? current[index - 1]?.id
      commit(removeBlock(current, blockId))
      if (focusId) focusBlock(focusId)
    },
    [blocksRef, commit, focusBlock],
  )

  const exitListBlockItem = useCallback(
    (blockId: string, itemId: string) => {
      const paragraph = createParagraphBlock()
      commit(exitListItem(blocksRef.current, blockId, itemId, paragraph))
      focusBlock(paragraph.id)
    },
    [blocksRef, commit, focusBlock],
  )

  const splitTextBlock = useCallback(
    (blockId: string, beforeHtml: string, afterHtml: string) => {
      const current = blocksRef.current
      const index = current.findIndex((block) => block.id === blockId)
      const block = current[index]
      if (
        index < 0 ||
        !block ||
        !(
          block.type === 'paragraph' ||
          block.type === 'heading' ||
          block.type === 'quote'
        )
      ) {
        return
      }
      const paragraph = { ...createParagraphBlock(), html: afterHtml }
      const updatedBlock = { ...block, html: beforeHtml }
      commit([
        ...current.slice(0, index),
        updatedBlock,
        paragraph,
        ...current.slice(index + 1),
      ])
      focusBlock(paragraph.id)
    },
    [blocksRef, commit, focusBlock],
  )

  return {
    replaceBlock,
    insertBlock,
    insertToolbarBlock,
    insertImageBlock,
    convertBlock,
    moveToolbarBlock,
    duplicateToolbarBlock,
    deleteToolbarBlock,
    exitListBlockItem,
    splitTextBlock,
  }
}
