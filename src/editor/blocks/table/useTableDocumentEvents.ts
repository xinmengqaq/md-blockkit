import {
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { getEditorSelection } from '@/editor/selection/selectionRange'
import type { TableCellArea } from '@/model/commands'

import { tableMenuInteractiveSelector } from './tableConstants'
import type { EdgePositions } from './useTableCellEdgePositions'

type UseTableDocumentEventsOptions = {
  locked: boolean
  selectedIds: string[]
  currentCellId: string | null
  currentArea: TableCellArea | undefined
  menuOpen: boolean
  isContextMenuOpen?: () => boolean
  wrapRef: RefObject<HTMLDivElement | null>
  pointerDownInsideRef: MutableRefObject<boolean>
  clearRange: () => void
  clearSelection: () => void
  closeMenu: () => void
  setCurrentCellId: (id: string | null) => void
  setEdgePositions: Dispatch<SetStateAction<EdgePositions | null>>
  setActiveId: (id: string | null) => void
}

export const useTableDocumentEvents = ({
  locked,
  selectedIds,
  currentCellId,
  currentArea,
  menuOpen,
  isContextMenuOpen,
  wrapRef,
  pointerDownInsideRef,
  clearRange,
  clearSelection,
  closeMenu,
  setCurrentCellId,
  setEdgePositions,
  setActiveId,
}: UseTableDocumentEventsOptions) => {
  useEffect(() => {
    if (!locked) return
    clearSelection()
    closeMenu()
    setCurrentCellId(null)
    setEdgePositions(null)
  }, [
    clearSelection,
    closeMenu,
    locked,
    setCurrentCellId,
    setEdgePositions,
  ])

  useEffect(() => {
    if (currentCellId && !currentArea) {
      setCurrentCellId(null)
      setEdgePositions(null)
    }
  }, [currentArea, currentCellId, setCurrentCellId, setEdgePositions])

  useEffect(() => {
    const resetPointerDown = () => {
      pointerDownInsideRef.current = false
    }
    document.addEventListener('pointerup', resetPointerDown, true)
    document.addEventListener('pointercancel', resetPointerDown, true)
    return () => {
      document.removeEventListener('pointerup', resetPointerDown, true)
      document.removeEventListener('pointercancel', resetPointerDown, true)
    }
  }, [pointerDownInsideRef])

  // 点击表格及其菜单之外时，清理残留的单元格范围选区。
  useEffect(() => {
    if (locked || !selectedIds.length) return
    const handleOutsidePointerDown = (event: Event) => {
      const wrap = wrapRef.current
      if (wrap && event.target instanceof Node && wrap.contains(event.target))
        return
      if (
        event.target instanceof Element &&
        event.target.closest(tableMenuInteractiveSelector)
      ) {
        return
      }
      clearRange()
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown, true)
    document.addEventListener('mousedown', handleOutsidePointerDown, true)
    document.addEventListener('click', handleOutsidePointerDown, true)
    return () => {
      document.removeEventListener(
        'pointerdown',
        handleOutsidePointerDown,
        true,
      )
      document.removeEventListener('mousedown', handleOutsidePointerDown, true)
      document.removeEventListener('click', handleOutsidePointerDown, true)
    }
  }, [clearRange, locked, selectedIds.length, wrapRef])

  useEffect(() => {
    if (locked || !selectedIds.length) return
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        isComposingKeyboardEvent(event) ||
        menuOpen ||
        isContextMenuOpen?.()
      ) {
        return
      }
      clearRange()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [
    clearRange,
    isContextMenuOpen,
    locked,
    menuOpen,
    selectedIds.length,
  ])

  useEffect(() => {
    if (locked) return
    const handleSelectionChange = () => {
      const wrap = wrapRef.current
      if (!wrap) return
      const editor = wrap.closest<HTMLElement>('.block-editor')
      const textSelection = getEditorSelection(editor ?? null)
      if (
        !textSelection ||
        textSelection.range.collapsed ||
        !wrap.contains(textSelection.editable)
      ) {
        return
      }
      const cellElement = textSelection.editable.closest<HTMLElement>(
        '[data-table-cell-id]',
      )
      const cellId = cellElement?.dataset.tableCellId
      if (!cellId) return
      // 文字选区与单元格范围选区可以同时存在，只更新当前单元格。
      setActiveId(cellId)
    }
    document.addEventListener('selectionchange', handleSelectionChange)
    return () =>
      document.removeEventListener('selectionchange', handleSelectionChange)
  }, [locked, setActiveId, wrapRef])
}
