import type { RefObject } from 'react'

import { useEnterMotion } from '@/motion'
import type { ImageOperationFeedback } from '../interactions/useEditorImageUpload'

type ImageOperationOverlayProps = {
  editorRef: RefObject<HTMLDivElement | null>
  feedback: ImageOperationFeedback
}

export const ImageOperationOverlay = ({
  editorRef,
  feedback,
}: ImageOperationOverlayProps) => {
  const overlayRef = useEnterMotion<HTMLDivElement>('inline')
  const editor = editorRef.current
  let left = 8
  let top = 8
  if (editor) {
    const editorRect = editor.getBoundingClientRect()
    if (feedback.anchor?.x !== undefined && feedback.anchor?.y !== undefined) {
      left = feedback.anchor.x - editorRect.left + 8
      top = feedback.anchor.y - editorRect.top + 8
    } else if (feedback.anchor?.blockId) {
      const blockElement = Array.from(
        editor.querySelectorAll<HTMLElement>('[data-block-id]'),
      ).find((element) => element.dataset.blockId === feedback.anchor?.blockId)
      if (blockElement) {
        const rect = blockElement.getBoundingClientRect()
        left = rect.left - editorRect.left
        top = rect.bottom - editorRect.top + 4
      }
    }
  }
  return (
    <div
      ref={overlayRef}
      aria-live={feedback.kind === 'processing' ? 'polite' : undefined}
      className={`block-editor__image-operation-status block-editor__image-operation-status--${feedback.kind}`}
      data-image-operation-status={feedback.kind}
      role={feedback.kind === 'error' ? 'alert' : 'status'}
      style={{ left: Math.max(0, left), top: Math.max(0, top) }}
    >
      {feedback.message}
    </div>
  )
}
