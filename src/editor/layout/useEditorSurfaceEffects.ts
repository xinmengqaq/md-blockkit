import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useEditorFeatureState } from '@/lazy/useEditorFeature'
import type { EditorBlock, ImageBlock } from '@/model/types'
import { findSlashEditable } from '../interactions/slashMenuDom'
import { isSlashMenuBlockValid } from '../interactions/slashMenu'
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

  const slashMenu = model.slashMenu

  useLayoutEffect(() => {
    if (!slashMenu) return
    if (readOnly || disabled || readingMode) {
      model.closeSlashMenu()
      return
    }
    if (model.selectedBlockIds.length > 0 || model.moveState) {
      model.closeSlashMenu()
      return
    }
    const block = model.blocksRef.current.find(
      (current) => current.id === slashMenu.blockId,
    )
    if (
      !block ||
      !isSlashMenuBlockValid(
        block,
        slashMenu.itemId,
        slashMenu.openedContentRevision,
        model.getContentRevision(),
      )
    ) {
      model.closeSlashMenu()
    }
  }, [
    disabled,
    model,
    model.blocks,
    model.moveState,
    model.selectedBlockIds.length,
    readOnly,
    readingMode,
    slashMenu,
  ])

  useEffect(() => {
    if (!slashMenu) return
    const editor = model.editorRef.current
    if (!editor) return
    const close = () => model.closeSlashMenu()
    const getEditable = () =>
      findSlashEditable(editor, slashMenu.blockId, slashMenu.itemId)
    const onSelectionChange = () => {
      const selection = window.getSelection()
      if (!selection || selection.rangeCount === 0) return
      if (!selection.isCollapsed) {
        close()
        return
      }
      const editable = getEditable()
      if (!editable) return
      const range = selection.getRangeAt(0)
      if (!editable.contains(range.startContainer)) close()
    }
    const onOutsideEvent = (event: Event) => {
      const target = event.target
      if (target instanceof Element && target.closest('.block-editor__slash-menu')) {
        return
      }
      close()
    }
    const onFocusIn = (event: FocusEvent) => {
      const editable = getEditable()
      if (
        editable &&
        event.target instanceof Node &&
        editable.contains(event.target)
      ) {
        return
      }
      close()
    }
    const onScrollOrResize = () => {
      const editable = getEditable()
      if (!editable) return
      const rect = editable.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight || 0
      const viewportWidth =
        window.innerWidth || document.documentElement.clientWidth || 0
      if (
        viewportHeight > 0 &&
        (rect.bottom <= 0 || rect.top >= viewportHeight)
      ) {
        close()
        return
      }
      if (
        viewportWidth > 0 &&
        (rect.right <= 0 || rect.left >= viewportWidth)
      ) {
        close()
      }
    }
    document.addEventListener('selectionchange', onSelectionChange)
    document.addEventListener('mousedown', onOutsideEvent, true)
    document.addEventListener('click', onOutsideEvent, true)
    document.addEventListener('focusin', onFocusIn)
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange)
      document.removeEventListener('mousedown', onOutsideEvent, true)
      document.removeEventListener('click', onOutsideEvent, true)
      document.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
      window.removeEventListener('blur', close)
    }
  }, [model, slashMenu])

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
