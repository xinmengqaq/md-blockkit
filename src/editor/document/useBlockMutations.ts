import { useCallback, type MutableRefObject } from 'react'

import { createParagraphBlock } from '@/model/blockModel'
import {
  canConvertBlock,
  convertBlockChoice,
  createBlockByType,
  exitListItem,
  getDeleteFocusTarget,
  insertBlockAfter,
  insertBlockBefore,
  moveBlock,
  removeBlock,
  updateBlock,
} from '@/model/commands'
import type { HistoryCommitOptions } from '@/model/history'
import type {
  BlockTypeChoice,
  EditorBlock,
  ImageBlock,
  InsertionTarget,
} from '@/model/types'

type BlockMutationOptions = {
  // 快捷语法用触发文字换类型，转换完成后丢弃触发文字
  resetContent?: boolean
}

type BlockMutationDeps = {
  blocksRef: MutableRefObject<EditorBlock[]>
  commit: (next: EditorBlock[], options?: HistoryCommitOptions) => void
  focusBlock: (
    blockId: string,
    position?: 'start' | 'end' | { offset: number },
  ) => void
  clearBlockSelection: () => void
  selectBlock: (blockId: string, mode: 'toggle' | 'range') => void
  insertMenu: InsertionTarget | null
  closeInsertMenu: (restoreFocus?: boolean) => boolean
}

export const useBlockMutations = ({
  blocksRef,
  commit,
  focusBlock,
  clearBlockSelection,
  selectBlock,
  insertMenu,
  closeInsertMenu,
}: BlockMutationDeps) => {
  const replaceBlock = useCallback(
    (block: EditorBlock, options?: HistoryCommitOptions) =>
      commit(updateBlock(blocksRef.current, block.id, block), options),
    [blocksRef, commit],
  )

  const insertBlock = useCallback(
    (choice: BlockTypeChoice) => {
      if (!insertMenu) return
      let block = createBlockByType(choice.type)
      if (block.type === 'heading' && choice.level) {
        block = { ...block, level: choice.level }
      }
      const current = blocksRef.current
      const next =
        insertMenu.position === 'before'
          ? insertBlockBefore(current, insertMenu.blockId, block)
          : insertBlockAfter(current, insertMenu.blockId, block)
      if (next === current) return
      commit(next)
      closeInsertMenu(false)
      focusBlock(block.id, 'start')
    },
    [blocksRef, closeInsertMenu, commit, focusBlock, insertMenu],
  )

  const insertBlockAt = useCallback(
    (target: InsertionTarget, choice: BlockTypeChoice) => {
      let block = createBlockByType(choice.type)
      if (block.type === 'heading' && choice.level) {
        block = { ...block, level: choice.level }
      }
      const current = blocksRef.current
      const next =
        target.position === 'before'
          ? insertBlockBefore(current, target.blockId, block)
          : insertBlockAfter(current, target.blockId, block)
      if (next === current) return false
      commit(next)
      focusBlock(block.id, 'start')
      return true
    },
    [blocksRef, commit, focusBlock],
  )

  const insertToolbarBlock = useCallback(
    (blockId: string, type: EditorBlock['type'], position: 'before' | 'after' = 'after') => {
      const block = createBlockByType(type)
      const current = blocksRef.current
      const next =
        position === 'before'
          ? insertBlockBefore(current, blockId, block)
          : insertBlockAfter(current, blockId, block)
      if (next === current) return
      commit(next)
      focusBlock(block.id)
    },
    [blocksRef, commit, focusBlock],
  )

  const insertImageBlock = useCallback(
    (url: string, alt = '', target?: InsertionTarget) => {
      const image = {
        ...createBlockByType('image'),
        url,
        alt,
      } as ImageBlock
      const current = blocksRef.current
      let next: EditorBlock[]
      if (target) {
        next =
          target.position === 'before'
            ? insertBlockBefore(current, target.blockId, image)
            : insertBlockAfter(current, target.blockId, image)
      } else {
        const anchorId = current.at(-1)?.id
        next = anchorId
          ? insertBlockAfter(current, anchorId, image)
          : [image]
      }
      if (next === current) return
      commit(next)
      closeInsertMenu(false)
      focusBlock(image.id)
    },
    [blocksRef, closeInsertMenu, commit, focusBlock],
  )

  const convertBlock = useCallback(
    (
      blockId: string,
      choice: BlockTypeChoice,
      options?: BlockMutationOptions,
    ) => {
      const current = blocksRef.current
      const source = current.find((block) => block.id === blockId)
      if (!source || !canConvertBlock(source, choice).allowed) return
      let next = convertBlockChoice(current, blockId, choice)
      if (options?.resetContent) {
        if (choice.type === 'heading') {
          next = updateBlock(next, blockId, { html: '' })
        } else if (choice.type !== 'divider') {
          next = updateBlock(next, blockId, { html: '', code: '' })
        }
      }
      if (next.every((block, index) => block === current[index])) {
        focusBlock(blockId)
        return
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

  const deleteToolbarBlock = useCallback(
    (blockId: string) => {
      const current = blocksRef.current
      const next = removeBlock(current, blockId)
      const target = getDeleteFocusTarget(current, [blockId], next)
      commit(next)
      if (!target) return
      if (target.selectOnly) {
        clearBlockSelection()
        selectBlock(target.blockId, 'toggle')
        return
      }
      focusBlock(target.blockId, target.position)
    },
    [blocksRef, clearBlockSelection, commit, focusBlock, selectBlock],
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
    insertBlockAt,
    insertToolbarBlock,
    insertImageBlock,
    convertBlock,
    moveToolbarBlock,
    deleteToolbarBlock,
    exitListBlockItem,
    splitTextBlock,
  }
}
