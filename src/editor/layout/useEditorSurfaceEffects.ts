import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useEditorFeatureState } from '@/lazy/useEditorFeature'
import type { EditorBlock, ImageBlock } from '@/model/types'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { countMinHeightFillParagraphs } from './minHeightFill'

const findImageViewerBlock = (
  blocks: EditorBlock[],
  blockId: string,
): ImageBlock | undefined => {
  for (const block of blocks) {
    if (block.id === blockId) {
      return block.type === 'image' ? block : undefined
    }
    if (block.type === 'details') {
      const nested = findImageViewerBlock(block.blocks, blockId)
      if (nested) return nested
    }
  }
  return undefined
}

type UseEditorSurfaceEffectsOptions = {
  model: BlockEditorModel
  selectedImage: { clear: () => void }
  dismissContextMenu: () => void
  minHeight?: number
  readOnly: boolean
  disabled: boolean
  readingMode: boolean
  showShortcutMenu: boolean
  retainImageUrl?: (previewUrl: string) => () => void
}

export const useEditorSurfaceEffects = ({
  model,
  selectedImage,
  dismissContextMenu,
  minHeight,
  readOnly,
  disabled,
  readingMode,
  showShortcutMenu,
  retainImageUrl,
}: UseEditorSurfaceEffectsOptions) => {
  const {
    clearBlockSelection,
    closeInsertMenu,
    discardTailDraft,
    setShortcutDrawerOpen,
    setToolbarBlockId,
  } = model
  const [viewerBlockId, setViewerBlockId] = useState<string | null>(null)
  const viewerBlock = viewerBlockId
    ? findImageViewerBlock(model.blocks, viewerBlockId)
    : undefined
  const canOpenViewer = !disabled && (!readOnly || readingMode)
  const viewerState = useEditorFeatureState(
    'image-viewer',
    Boolean(viewerBlock && canOpenViewer),
  )
  const viewerModule = viewerState.module
  const fillKey =
    minHeight === undefined
      ? null
      : `${model.documentRevision}:${minHeight}`
  const filledKeyRef = useRef<string | null>(null)
  const previousReadingModeRef = useRef(readingMode)

  useLayoutEffect(() => {
    if (minHeight === undefined || readOnly || disabled) return
    if (fillKey === null || filledKeyRef.current === fillKey) return
    const editor = model.editorRef.current
    if (!editor) return
    const fill = () => {
      if (filledKeyRef.current === fillKey) return true
      const count = countMinHeightFillParagraphs(editor, minHeight)
      if (count === null) return false
      filledKeyRef.current = fillKey
      if (count > 0) model.appendFillParagraphs(count)
      return true
    }
    if (fill() || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (fill()) observer.disconnect()
    })
    observer.observe(editor.querySelector('.block-editor__document') ?? editor)
    return () => observer.disconnect()
  }, [
    disabled,
    fillKey,
    minHeight,
    model,
    readOnly,
  ])

  useEffect(() => {
    if (!viewerBlock || !canOpenViewer) {
      if (viewerBlockId) setViewerBlockId(null)
      return
    }
  }, [canOpenViewer, viewerBlock, viewerBlockId])

  useEffect(() => {
    if (!viewerBlock?.url || !retainImageUrl || !canOpenViewer) return
    return retainImageUrl(viewerBlock.url)
  }, [canOpenViewer, retainImageUrl, viewerBlock?.url])

  // 切换阅读/编辑模式只清理临时选区与浮层，不改正文和历史。
  useEffect(() => {
    if (showShortcutMenu) return
    setShortcutDrawerOpen(false)
  }, [setShortcutDrawerOpen, showShortcutMenu])

  useEffect(() => {
    if (previousReadingModeRef.current === readingMode) return
    previousReadingModeRef.current = readingMode
    clearBlockSelection()
    closeInsertMenu(false)
    model.cancelMove()
    setShortcutDrawerOpen(false)
    dismissContextMenu()
    selectedImage.clear()
    setViewerBlockId(null)
    if (readingMode) {
      model.discardTailDraft()
      window.getSelection()?.removeAllRanges()
    }
  }, [
    clearBlockSelection,
    closeInsertMenu,
    dismissContextMenu,
    model,
    readingMode,
    selectedImage,
    setShortcutDrawerOpen,
  ])

  useEffect(() => {
    if (!disabled) return
    clearBlockSelection()
    discardTailDraft()
    setToolbarBlockId(null)
    closeInsertMenu(false)
    setShortcutDrawerOpen(false)
    dismissContextMenu()
    setViewerBlockId(null)
  }, [
    clearBlockSelection,
    disabled,
    dismissContextMenu,
    closeInsertMenu,
    discardTailDraft,
    setShortcutDrawerOpen,
    setToolbarBlockId,
  ])

  return {
    viewerBlockId,
    setViewerBlockId,
    viewerBlock,
    canOpenViewer,
    viewerState,
    viewerModule,
  }
}
