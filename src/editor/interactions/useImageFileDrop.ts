import { isHostContent } from '../hostContent'
import {
  useCallback,
  useEffect,
  useState,
  type DragEvent as ReactDragEvent,
} from 'react'

import { isBlockEmpty } from '@/model/blockModel'
import type { BlockEditorModel } from '../useBlockEditorModel'
import {
  getDroppedImageFiles,
  isImageFileDrag,
  type FileTransferLike,
} from './imageFilePolicy'
import type { ImagePlacementTarget } from './imagePlacement'
import type { EditorImageUpload } from './useEditorImageUpload'

export type ImageDropIndicator = {
  boundary: number
  top: number
  left: number
  width: number
}

type UseImageFileDropOptions = {
  model: BlockEditorModel
  imageUpload: EditorImageUpload
  enabled: boolean
}

type DropComputation = {
  indicator: ImageDropIndicator
  target: ImagePlacementTarget
}

const getBlockElements = (editor: HTMLElement) => {
  const map = new Map<string, HTMLElement>()
  editor
    .querySelectorAll<HTMLElement>('[data-block-id]')
    .forEach((element) => {
      if (element.dataset.blockId) map.set(element.dataset.blockId, element)
    })
  return map
}

export const useImageFileDrop = ({
  model,
  imageUpload,
  enabled,
}: UseImageFileDropOptions) => {
  const [indicator, setIndicator] = useState<ImageDropIndicator | null>(null)

  useEffect(() => {
    if (!enabled) setIndicator(null)
  }, [enabled])

  const computeDrop = useCallback(
    (event: ReactDragEvent<HTMLDivElement>): DropComputation | null => {
      const editor = model.editorRef.current
      if (!editor) return null
      const blocks = model.blocksRef.current
      const elements = getBlockElements(editor)
      const blockRects = blocks.map((block) => {
        const element = elements.get(block.id)
        const rect = element?.getBoundingClientRect()
        return rect && rect.height > 0 ? rect : null
      })

      let boundary = blocks.length
      for (let index = 0; index < blocks.length; index += 1) {
        const rect = blockRects[index]
        if (rect && event.clientY < rect.top + rect.height / 2) {
          boundary = index
          break
        }
      }

      let replaceBlockId: string | undefined
      let replaceExpectedHtml: string | undefined
      let underIndex = -1
      for (let index = 0; index < blocks.length; index += 1) {
        const rect = blockRects[index]
        if (
          rect &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        ) {
          underIndex = index
          break
        }
      }
      const underBlock = underIndex >= 0 ? blocks[underIndex] : undefined
      if (
        underBlock &&
        underBlock.type === 'paragraph' &&
        isBlockEmpty(underBlock)
      ) {
        replaceBlockId = underBlock.id
        replaceExpectedHtml = underBlock.html
      }

      const editorRect = editor.getBoundingClientRect()
      const documentSurface =
        editor.querySelector<HTMLElement>('.block-editor__document') ?? editor
      const documentRect = documentSurface.getBoundingClientRect()

      let lineTop: number
      if (boundary < blocks.length) {
        lineTop =
          blockRects[boundary]?.top ??
          documentRect.top
      } else if (blocks.length > 0) {
        const lastRect = blockRects[blocks.length - 1]
        lineTop = lastRect?.bottom ?? documentRect.bottom
      } else {
        lineTop = documentRect.top
      }

      const previous = blocks[boundary - 1]
      const next = blocks[boundary]
      const target: ImagePlacementTarget = {
        kind: 'boundary',
        boundary,
        prevId: previous?.id ?? null,
        nextId: next?.id ?? null,
        ...(replaceBlockId
          ? { replaceBlockId, replaceExpectedHtml }
          : {}),
      }
      return {
        indicator: {
          boundary,
          top: lineTop - editorRect.top,
          left: documentRect.left - editorRect.left,
          width: documentRect.width,
        },
        target,
      }
    },
    [model.blocksRef, model.editorRef],
  )

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (isHostContent(event.target)) return
    if (!enabled) return
    const transfer = event.dataTransfer as unknown as FileTransferLike
    if (!transfer || !isImageFileDrag(transfer)) {
      setIndicator(null)
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    const computed = computeDrop(event)
    if (!computed) return
    setIndicator(computed.indicator)
  }

  const handleDragEnter = (event: ReactDragEvent<HTMLDivElement>) => {
    if (isHostContent(event.target)) return
    if (!enabled) return
    const transfer = event.dataTransfer as unknown as FileTransferLike
    if (!transfer || !isImageFileDrag(transfer)) return
    event.preventDefault()
    const computed = computeDrop(event)
    if (computed) setIndicator(computed.indicator)
  }

  const handleDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    const nextTarget = event.relatedTarget as Node | null
    if (nextTarget && event.currentTarget.contains(nextTarget)) return
    setIndicator(null)
  }

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (isHostContent(event.target)) return
    if (!enabled) return
    const transfer = event.dataTransfer as unknown as FileTransferLike
    const files = transfer ? getDroppedImageFiles(transfer) : []
    const computed = computeDrop(event)
    setIndicator(null)
    if (!files.length) return
    event.preventDefault()
    if (!computed) return
    const anchor = {
      x: event.clientX,
      y: event.clientY,
    }
    const placementBlockId =
      computed.target.kind === 'boundary'
        ? (computed.target.replaceBlockId ??
          computed.target.nextId ??
          computed.target.prevId ??
          undefined)
        : undefined
    imageUpload.dropImageFiles(files, computed.target, {
      ...(placementBlockId ? { blockId: placementBlockId } : {}),
      ...anchor,
    })
  }

  return {
    indicator,
    dropHandlers: {
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop,
    },
  }
}
