import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { text } from '../text'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { writeBlocksToClipboard } from './clipboard'

type SelectionClipboardStatus = {
  tone: 'success' | 'error'
  message: string
}

export const useSelectionClipboard = (
  model: BlockEditorModel,
  readOnly: boolean,
  disabled: boolean,
) => {
  const [status, setStatus] = useState<SelectionClipboardStatus | null>(null)
  const operationRef = useRef(0)
  const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

  useLayout(() => {
    setStatus(null)
    return () => {
      operationRef.current += 1
    }
  }, [model.selectedBlockIds, readOnly, disabled])

  const getSelectedBlocks = useCallback(() => {
    const selected = new Set(model.selectedBlockIds)
    return model.blocksRef.current.filter((block) => selected.has(block.id))
  }, [model])

  const copySelectedBlocks = useCallback(async () => {
    const blocks = getSelectedBlocks()
    if (!blocks.length) return
    const operation = ++operationRef.current
    const ok = await writeBlocksToClipboard(blocks)
    if (operation !== operationRef.current) return
    setStatus(
      ok
        ? { tone: 'success', message: text.selection.copied(blocks.length) }
        : { tone: 'error', message: text.selection.copyFailed },
    )
  }, [getSelectedBlocks])

  const cutSelectedBlocks = useCallback(async () => {
    if (readOnly || disabled) return
    const blocks = getSelectedBlocks()
    if (!blocks.length) return
    const operation = ++operationRef.current
    const ok = await writeBlocksToClipboard(blocks)
    if (operation !== operationRef.current) return
    // 选区未变时，同一 ID 的内容也可能已被修改。
    const current = getSelectedBlocks()
    if (
      current.length !== blocks.length ||
      blocks.some((block, i) => current[i] !== block)
    ) {
      return
    }
    if (!ok) {
      setStatus({ tone: 'error', message: text.selection.cutFailed })
      return
    }
    if (!model.deleteSelectedBlocks()) return
    setStatus({
      tone: 'success',
      message: text.selection.cutDone(blocks.length),
    })
  }, [getSelectedBlocks, model, readOnly, disabled])

  return {
    copySelectedBlocks,
    cutSelectedBlocks,
    selectionClipboardStatus: status,
  }
}
