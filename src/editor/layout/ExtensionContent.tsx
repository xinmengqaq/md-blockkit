import { useRef } from 'react'
import type { ExtensionBlock } from '@/model/types'
import { text } from '../text'
import type { BlockEditorModel } from '../useBlockEditorModel'

export const ExtensionContent = ({
  block,
  model,
  readOnly,
}: {
  block: ExtensionBlock
  model: BlockEditorModel
  readOnly: boolean
}) => {
  const definition = model.extensions?.find((item) => item.name === block.name)
  const locked = useRef(readOnly)
  locked.current = readOnly
  const update = (data: string) => {
    if (locked.current || typeof data !== 'string') return
    const current = model.blocksRef.current.find((item) => item.id === block.id)
    if (current?.type === 'extension' && current.data !== data) {
      model.replaceBlock({ ...current, data })
    }
  }
  return (
    <div
      data-block-focus-target
      tabIndex={-1}
      role="group"
      aria-label={definition?.label ?? block.name}
    >
      {block.unplaced && (
        <div role="status">
          {text.extension.unplaced}
          {!readOnly && (
            <button
              type="button"
              onClick={() => model.replaceBlock({ ...block, unplaced: false })}
            >
              {text.extension.confirm}
            </button>
          )}
        </div>
      )}
      {definition ? (
        <div
          className="block-editor__extension"
          onPointerDown={(event) => {
            event.stopPropagation()
            if (model.selectedBlockIds.length) model.clearBlockSelection()
          }}
          onKeyDown={(event) => event.stopPropagation()}
          onPaste={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.stopPropagation()}
          onDrop={(event) => event.stopPropagation()}
          onDragOver={(event) => event.stopPropagation()}
        >
          {definition.render({ data: block.data, readOnly, update })}
        </div>
      ) : (
        text.extension.unsupported(block.name)
      )}
    </div>
  )
}
