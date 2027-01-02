import { useCallback, useRef, useState } from 'react'

import {
  convertSelectedBlocks as convertSelectedBlocksCommand,
  duplicateBlocks as duplicateBlocksCommand,
  formatSelectedBlocks,
  getDeleteFocusTarget,
  getMoveTargetBoundaries,
  moveSelectedBlocksToTarget,
  removeSelectedBlocks,
  type BulkInlineFormat,
} from '@/model/commands'
import { canConvertSelectedBlocks } from '@/model/conversion'
import type {
  BlockSelectionSnapshot,
  BlockTypeChoice,
  EditorBlock,
} from '@/model/types'
import type { DocumentSession } from '../document/useDocumentSession'
import type { BlockFocusPosition } from './useBlockFocus'

export type MultiSelectionMoveState = {
  blockIds: string[]
  boundaries: number[]
  targetBoundary: number
}

type FocusBlock = (blockId: string, position?: BlockFocusPosition) => void

const isTextFocusBlock = (block: EditorBlock) =>
  block.type === 'paragraph' ||
  block.type === 'heading' ||
  block.type === 'quote' ||
  block.type === 'unordered-list' ||
  block.type === 'ordered-list' ||
  block.type === 'task-list' ||
  block.type === 'code'

export const useMultiBlockSelection = (
  session: DocumentSession,
  focusBlock: FocusBlock,
) => {
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([])
  const selectedIdsRef = useRef<string[]>([])
  const selectionAnchorRef = useRef<string | null>(null)
  const [moveState, setMoveStateState] =
    useState<MultiSelectionMoveState | null>(null)
  const moveStateRef = useRef<MultiSelectionMoveState | null>(null)
  const { blocksRef, commit, recordSelectionSnapshot } = session

  const updateMoveState = useCallback(
    (next: MultiSelectionMoveState | null) => {
      moveStateRef.current = next
      setMoveStateState(next)
    },
    [],
  )

  const publishSelection = useCallback(
    (blockIds: string[], anchorId: string | null) => {
      const nextIds = [...blockIds]
      selectedIdsRef.current = nextIds
      selectionAnchorRef.current = anchorId
      setSelectedBlockIds(nextIds)
      recordSelectionSnapshot(
        nextIds.length ? { blockIds: nextIds, anchorId } : null,
      )
      if (moveStateRef.current) updateMoveState(null)
    },
    [recordSelectionSnapshot, updateMoveState],
  )

  const selectBlock = useCallback(
    (blockId: string, mode: 'toggle' | 'range') => {
      const ids = blocksRef.current.map((block) => block.id)
      if (!ids.includes(blockId)) return
      if (mode === 'range') {
        const anchor = selectionAnchorRef.current ?? blockId
        const start = ids.indexOf(anchor)
        const end = ids.indexOf(blockId)
        if (start < 0 || end < 0) return
        const [from, to] = start < end ? [start, end] : [end, start]
        publishSelection(ids.slice(from, to + 1), anchor)
        return
      }
      const current = selectedIdsRef.current
      const next = current.includes(blockId)
        ? current.filter((id) => id !== blockId)
        : [...current, blockId]
      publishSelection(next, blockId)
    },
    [blocksRef, publishSelection],
  )

  const selectBlocks = useCallback(
    (blockIds: string[], anchorId?: string | null) => {
      const available = new Set(blocksRef.current.map((block) => block.id))
      const nextIds = Array.from(
        new Set(blockIds.filter((blockId) => available.has(blockId))),
      )
      const anchor =
        anchorId && nextIds.includes(anchorId)
          ? anchorId
          : (nextIds.at(-1) ?? null)
      publishSelection(nextIds, anchor)
    },
    [blocksRef, publishSelection],
  )

  const clearBlockSelection = useCallback(() => {
    publishSelection([], null)
  }, [publishSelection])

  const restoreBlockSelection = useCallback(
    (snapshot: BlockSelectionSnapshot | null) => {
      const available = new Set(blocksRef.current.map((block) => block.id))
      const nextIds = (snapshot?.blockIds ?? []).filter((blockId) =>
        available.has(blockId),
      )
      const anchor =
        snapshot?.anchorId && nextIds.includes(snapshot.anchorId)
          ? snapshot.anchorId
          : (nextIds.at(-1) ?? null)
      publishSelection(nextIds, anchor)
    },
    [blocksRef, publishSelection],
  )

  const pruneSelection = useCallback(
    (nextIds: Set<string> | string[]) => {
      const allowed = nextIds instanceof Set ? nextIds : new Set(nextIds)
      const current = selectedIdsRef.current
      const next = current.filter((blockId) => allowed.has(blockId))
      if (next.length === current.length) return
      const anchor = selectionAnchorRef.current
      publishSelection(
        next,
        anchor && next.includes(anchor) ? anchor : (next.at(-1) ?? null),
      )
    },
    [publishSelection],
  )

  const deleteSelectedBlocks = useCallback(() => {
    // 选区 ref 先于 React 提交更新，旧剪切回调不能删除新选区。
    if (!selectedBlockIds.length || selectedIdsRef.current !== selectedBlockIds) {
      return false
    }
    const current = blocksRef.current
    const next = removeSelectedBlocks(current, selectedBlockIds)
    const target = getDeleteFocusTarget(current, selectedBlockIds, next)
    commit(next)
    clearBlockSelection()
    if (target?.selectOnly) {
      publishSelection([target.blockId], target.blockId)
    } else if (target) {
      focusBlock(target.blockId, target.position)
    }
    return true
  }, [
    blocksRef,
    clearBlockSelection,
    commit,
    focusBlock,
    publishSelection,
    selectedBlockIds,
  ])

  const duplicateBlocks = useCallback(
    (blockIds: string[]) => {
      const current = blocksRef.current
      const result = duplicateBlocksCommand(current, blockIds)
      if (!result.copies.length) return
      commit(result.blocks)
      const focusCopy = result.copies.at(-1)
      if (!focusCopy) return
      if (result.copies.every(isTextFocusBlock)) {
        publishSelection([], null)
        focusBlock(focusCopy.id, 'end')
        return
      }
      const copyIds = result.copies.map((copy) => copy.id)
      publishSelection(copyIds, copyIds.at(-1) ?? null)
    },
    [blocksRef, commit, focusBlock, publishSelection],
  )

  const duplicateSelectedBlocks = useCallback(() => {
    duplicateBlocks(selectedIdsRef.current)
  }, [duplicateBlocks])

  const beginMove = useCallback(() => {
    const current = blocksRef.current
    const ids = selectedIdsRef.current
    if (!ids.length) return
    const boundaries = getMoveTargetBoundaries(current, ids)
    if (!boundaries.length) return
    const selected = new Set(ids)
    let lastIndex = -1
    current.forEach((block, index) => {
      if (selected.has(block.id)) lastIndex = index
    })
    const initial =
      boundaries.find((boundary) => boundary > lastIndex) ??
      boundaries.at(-1) ??
      boundaries[0]
    updateMoveState({
      blockIds: ids,
      boundaries,
      targetBoundary: initial,
    })
  }, [blocksRef, updateMoveState])

  const setMoveTarget = useCallback(
    (targetBoundary: number) => {
      const state = moveStateRef.current
      if (!state || !state.boundaries.includes(targetBoundary)) return
      updateMoveState({ ...state, targetBoundary })
    },
    [updateMoveState],
  )

  const moveTargetBy = useCallback(
    (direction: 1 | -1) => {
      const state = moveStateRef.current
      if (!state) return
      const currentIndex = state.boundaries.indexOf(state.targetBoundary)
      const nextIndex =
        (currentIndex + direction + state.boundaries.length) %
        state.boundaries.length
      updateMoveState({
        ...state,
        targetBoundary:
          state.boundaries[nextIndex] ?? state.targetBoundary,
      })
    },
    [updateMoveState],
  )

  const confirmMove = useCallback(() => {
    const state = moveStateRef.current
    if (!state) return
    const current = blocksRef.current
    const next = moveSelectedBlocksToTarget(
      current,
      state.blockIds,
      state.targetBoundary,
    )
    updateMoveState(null)
    if (next === current) return
    commit(next)
    const firstId = state.blockIds[0]
    const firstBlock = next.find((block) => block.id === firstId)
    if (
      firstBlock &&
      firstBlock.type !== 'image' &&
      firstBlock.type !== 'extension' &&
      firstBlock.type !== 'divider'
    ) {
      focusBlock(firstId)
    }
  }, [blocksRef, commit, focusBlock, updateMoveState])

  const moveSelectedBlocksToBoundary = useCallback(
    (boundary: number) => {
      const state = moveStateRef.current
      if (!state || !state.boundaries.includes(boundary)) return
      updateMoveState({ ...state, targetBoundary: boundary })
      confirmMove()
    },
    [confirmMove, updateMoveState],
  )

  const cancelMove = useCallback(() => {
    updateMoveState(null)
  }, [updateMoveState])

  const convertSelectedBlocks = useCallback(
    (choice: BlockTypeChoice) => {
      const selected = selectedIdsRef.current
      if (!selected.length) return
      const current = blocksRef.current
      const support = canConvertSelectedBlocks(current, selected, choice)
      if (!support.allowed) return
      const next = convertSelectedBlocksCommand(current, selected, choice)
      if (next.every((block, index) => block === current[index])) return
      commit(next)
    },
    [blocksRef, commit],
  )

  const convertSelectedToParagraph = useCallback(() => {
    convertSelectedBlocks({ type: 'paragraph' })
  }, [convertSelectedBlocks])

  const formatSelected = useCallback(
    (tag: BulkInlineFormat) => {
      const selected = selectedIdsRef.current
      if (!selected.length) return
      commit(formatSelectedBlocks(blocksRef.current, selected, tag))
    },
    [blocksRef, commit],
  )

  return {
    selectedBlockIds,
    moveState,
    selectionAnchorRef,
    selectBlock,
    selectBlocks,
    clearBlockSelection,
    restoreBlockSelection,
    pruneSelection,
    deleteSelectedBlocks,
    duplicateBlocks,
    duplicateSelectedBlocks,
    beginMove,
    setMoveTarget,
    moveTargetBy,
    moveSelectedBlocksToBoundary,
    confirmMove,
    cancelMove,
    convertSelectedBlocks,
    convertSelectedToParagraph,
    formatSelected,
  }
}

export type MultiBlockSelection = ReturnType<typeof useMultiBlockSelection>
