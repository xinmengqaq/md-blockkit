import type { KeyboardEvent, RefObject } from 'react'

import { hasSelectedTextIn } from '@/editor/selection/selectionRange'
import type { EditorKeymap } from '@/editor/keymap/resolve'
import type { TableCellArea } from '@/model/commands'
import { insertTableRow } from '@/model/commands'
import type { TableBlock } from '@/model/types'

import { FORMAT_SHORTCUT_IDS } from './tableConstants'

type TableCellKeyDownOptions = {
  locked: boolean
  activeArea: TableCellArea | undefined
  block: TableBlock
  keymap: EditorKeymap
  onChange: (block: TableBlock) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  wrapRef: RefObject<HTMLDivElement | null>
  selectedIds: string[]
  clearRange: () => void
}

export const handleTableCellKeyDown = (
  event: KeyboardEvent<HTMLElement>,
  {
    locked,
    activeArea,
    block,
    keymap,
    onChange,
    onKeyDown,
    wrapRef,
    selectedIds,
    clearRange,
  }: TableCellKeyDownOptions,
) => {
  if (locked) return
  if (event.defaultPrevented) return
  if (event.nativeEvent.isComposing) {
    onKeyDown(event)
    return
  }
  const hasSelection = hasSelectedTextIn(event.currentTarget)
  const explicitRowBefore =
    Boolean(activeArea) &&
    keymap.matchesExplicit('table:insert-row-before', event)
  const explicitRowAfter =
    Boolean(activeArea) &&
    keymap.matchesExplicit('table:insert-row-after', event)
  const explicitMove = keymap.matchesExplicit('table:move-cell', event)
  const explicitLineBreak = keymap.matchesExplicit(
    'block:line-break',
    event,
  )
  const explicitFormat =
    hasSelection &&
    FORMAT_SHORTCUT_IDS.some((id) => keymap.matchesExplicit(id, event))
  if (
    explicitRowBefore ||
    explicitRowAfter ||
    explicitMove ||
    explicitFormat ||
    explicitLineBreak
  ) {
    if (activeArea && explicitRowBefore) {
      event.preventDefault()
      onChange(insertTableRow(block, activeArea.row, 'before'))
      return
    }
    if (activeArea && explicitRowAfter) {
      event.preventDefault()
      onChange(insertTableRow(block, activeArea.row, 'after'))
      return
    }
    if (explicitMove) {
      const moveIndex = keymap.matchIndex('table:move-cell', event)
      if (moveIndex >= 0) {
        const inputs = Array.from(
          wrapRef.current?.querySelectorAll<HTMLElement>(
            '[data-table-cell-input]',
          ) ?? [],
        )
        const index = inputs.indexOf(event.currentTarget)
        const nextIndex = index + (moveIndex === 0 ? 1 : -1)
        if (inputs[nextIndex]) {
          event.preventDefault()
          if (selectedIds.length) clearRange()
          inputs[nextIndex].focus()
          return
        }
      }
    }
    onKeyDown(event)
    return
  }
  if (activeArea) {
    if (keymap.matches('table:insert-row-before', event)) {
      event.preventDefault()
      onChange(insertTableRow(block, activeArea.row, 'before'))
      return
    }
    if (keymap.matches('table:insert-row-after', event)) {
      event.preventDefault()
      onChange(insertTableRow(block, activeArea.row, 'after'))
      return
    }
  }
  const moveIndex = keymap.matchIndex('table:move-cell', event)
  if (moveIndex >= 0) {
    const inputs = Array.from(
      wrapRef.current?.querySelectorAll<HTMLElement>(
        '[data-table-cell-input]',
      ) ?? [],
    )
    const index = inputs.indexOf(event.currentTarget)
    const nextIndex = index + (moveIndex === 0 ? 1 : -1)
    if (inputs[nextIndex]) {
      event.preventDefault()
      if (selectedIds.length) clearRange()
      inputs[nextIndex].focus()
    }
  }
  onKeyDown(event)
}
