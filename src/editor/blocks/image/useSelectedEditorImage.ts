import { useEffect, useState } from 'react'

import type { EditorBlock, ImageBlock } from '@/model/types'

export const useSelectedEditorImage = (blocks: EditorBlock[]) => {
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

  return {
    block,
    selection,
    clear: () => setSelection(null),
    select: (blockId: string, anchor: HTMLElement) =>
      setSelection({ blockId, anchor }),
  }
}
