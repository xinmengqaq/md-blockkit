import { useCallback, useEffect, useRef, useState } from 'react'

import { getRectangularTableSelection } from '@/model/commands'
import type { TableBlock } from '@/model/types'

const getCellIds = (block: TableBlock) =>
  new Set(block.rows.flatMap((row) => row.map((cell) => cell.id)))

export const useTableSelection = (block: TableBlock) => {
  // selectedIds 只表示显式的多单元格范围；单击、放置光标和文字选区都不写入这里。
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [anchorId, setAnchorId] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const selectedIdsRef = useRef<string[]>([])
  const anchorIdRef = useRef<string | null>(null)
  const activeIdRef = useRef<string | null>(null)
  selectedIdsRef.current = selectedIds
  anchorIdRef.current = anchorId
  activeIdRef.current = activeId

  useEffect(() => {
    const ids = getCellIds(block)
    if (selectedIds.some((cellId) => !ids.has(cellId))) {
      setSelectedIds((current) => current.filter((cellId) => ids.has(cellId)))
    }
    if (anchorId && !ids.has(anchorId)) setAnchorId(null)
    if (activeId && !ids.has(activeId)) setActiveId(null)
  }, [activeId, anchorId, block, selectedIds])

  const clearRange = useCallback(() => {
    setSelectedIds([])
    setAnchorId(null)
  }, [])

  const clearSelection = useCallback(() => {
    setSelectedIds([])
    setAnchorId(null)
    setActiveId(null)
  }, [])

  // 单击单元格空白区域或双击单元格：明确选中该单元格。
  const selectCell = useCallback((cellId: string) => {
    setSelectedIds([cellId])
    setAnchorId(cellId)
    setActiveId(cellId)
  }, [])

  // 普通点击文字区域、放置光标或文字编辑：只更新当前目标，不显示单元格选中框。
  const focusCell = useCallback((cellId: string) => {
    setSelectedIds([])
    setAnchorId(cellId)
    setActiveId(cellId)
  }, [])

  // Shift + 点击：从锚点单元格选择矩形范围。
  const selectCellRange = useCallback(
    (cellId: string) => {
      const anchor = anchorIdRef.current ?? activeIdRef.current ?? cellId
      setSelectedIds(getRectangularTableSelection(block, anchor, cellId))
      setAnchorId(anchor)
      setActiveId(cellId)
    },
    [block],
  )

  // 右键目标单元格设为操作目标；已在选中范围内则保留整个范围。
  // 目标不在范围内时改为单选该单元格，保证右键任何单元格都有明确选中态。
  const prepareContextMenu = useCallback((cellId: string) => {
    setActiveId(cellId)
    if (!selectedIdsRef.current.includes(cellId)) {
      setSelectedIds([cellId])
      setAnchorId(cellId)
    }
  }, [])

  return {
    selectedIds,
    setSelectedIds,
    anchorId,
    activeId,
    setActiveId,
    selectCell,
    focusCell,
    selectCellRange,
    prepareContextMenu,
    clearRange,
    clearSelection,
  }
}
