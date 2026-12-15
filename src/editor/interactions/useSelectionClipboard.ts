import { useCallback, useEffect, useRef, useState } from 'react'

import { text } from '../text'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { writeBlocksToClipboard } from './clipboard'

type SelectionClipboardStatus = {
  tone: 'success' | 'error'
  message: string
}

export const useSelectionClipboard = (model: BlockEditorModel) => {
  const [status, setStatus] = useState<SelectionClipboardStatus | null>(null)
  const operationRef = useRef(0)
  const selectionKey = model.selectedBlockIds.join('|')

  useEffect(() => {
    setStatus(null)
  }, [selectionKey])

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
    const blocks = getSelectedBlocks()
    if (!blocks.length) return
    const operation = ++operationRef.current
    const ok = await writeBlocksToClipboard(blocks)
    if (operation !== operationRef.current) return
    if (!ok) {
      setStatus({ tone: 'error', message: text.selection.cutFailed })
      return
    }
    model.deleteSelectedBlocks()
    setStatus({
      tone: 'success',
      message: text.selection.cutDone(blocks.length),
    })
  }, [getSelectedBlocks, model])

  return {
    copySelectedBlocks,
    cutSelectedBlocks,
    selectionClipboardStatus: status,
  }
}
