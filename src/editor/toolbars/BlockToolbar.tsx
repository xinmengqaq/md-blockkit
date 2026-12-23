import { GripVertical } from 'lucide-react'
import { useRef } from 'react'

import { prefetchEditorFeature } from '@/lazy/features'
import { useEditorFeature } from '@/lazy/useEditorFeature'
import type { BlockType, BlockTypeChoice, EditorBlock } from '@/model/types'
import { text } from '../text'

export type BlockSelectionModifiers = {
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

type BlockToolbarProps = {
  block: EditorBlock
  open: boolean
  disabled: boolean
  disableMoveUp: boolean
  disableMoveDown: boolean
  disableDelete: boolean
  selected: boolean
  onToggle: (modifiers: BlockSelectionModifiers) => void
  onClose: () => void
  onConvert: (choice: BlockTypeChoice) => void
  onInsert: (type: BlockType) => void
  onMove: (direction: 'up' | 'down') => void
  onDuplicate: () => void
  onDelete: () => void
}

export const BlockToolbar = ({
  block,
  open,
  disabled,
  disableMoveUp,
  disableMoveDown,
  disableDelete,
  selected,
  onToggle,
  onClose,
  onConvert,
  onInsert,
  onMove,
  onDuplicate,
  onDelete,
}: BlockToolbarProps) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const overlays = useEditorFeature('floating-overlays', open)
  const prefetchOverlays = () => prefetchEditorFeature('floating-overlays')

  return (
    <>
      <button
        ref={triggerRef}
        aria-expanded={open}
        aria-pressed={selected}
        aria-label={text.blockMenu.open}
        className="block-editor__block-handle"
        disabled={disabled}
        title={text.blockMenu.label}
        type="button"
        onFocus={prefetchOverlays}
        onPointerEnter={prefetchOverlays}
        onClick={(event) =>
          onToggle({
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            shiftKey: event.shiftKey,
          })
        }
      >
        <GripVertical aria-hidden="true" />
      </button>
      {open && overlays ? (
        <overlays.BlockToolbarMenu
          block={block}
          disabled={disabled}
          disableDelete={disableDelete}
          disableMoveDown={disableMoveDown}
          disableMoveUp={disableMoveUp}
          triggerRef={triggerRef}
          onClose={onClose}
          onConvert={onConvert}
          onDelete={onDelete}
          onDuplicate={onDuplicate}
          onInsert={onInsert}
          onMove={onMove}
        />
      ) : null}
    </>
  )
}
