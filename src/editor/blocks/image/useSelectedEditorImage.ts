import { useCallback, useEffect, useState } from 'react'

import type { EditorBlock, ImageBlock } from '@/model/types'

export const useSelectedEditorImage = (
  blocks: EditorBlock[],
  disabled = false,
) => {
  const [selection, setSelection] = useState<{
    blockId: string
    anchor: HTMLElement
  } | null>(null)
  const block = blocks.find(
    (item): item is ImageBlock =>
      item.id === selection?.blockId && item.type === 'image',
  )

  useEffect(() => {
    if (selection && !block) setSelection(null)
  }, [block, selection])

  useEffect(() => {
    if (disabled && selection) setSelection(null)
  }, [disabled, selection])

  const clear = useCallback(() => setSelection(null), [])
  const select = useCallback(
    (blockId: string, anchor: HTMLElement) => {
      if (disabled) return
      setSelection({ blockId, anchor })
    },
    [disabled],
  )

  return { block, selection, clear, select }
}
