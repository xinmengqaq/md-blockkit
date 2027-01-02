import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { moveSelectedBlocksToTarget } from '@/model/commands'
import type { EditorBlock } from '@/model/types'
import type { BlockFocusPosition } from './useBlockFocus'

export type BlockDragState = {
  blockIds: string[]
  targetBoundary: number
}

type PendingDrag = {
  pointerId: number | undefined
  blockId: string
  startX: number
  startY: number
}

type ActiveDrag = PendingDrag & {
  blockIds: string[]
  targetBoundary: number
  container: HTMLDivElement
}

type BlockDragReorderOptions = {
  enabled: boolean
  blocksRef: MutableRefObject<EditorBlock[]>
  selectedBlockIds: string[]
  tailDraftId: string | null
  commit: (blocks: EditorBlock[]) => void
  clearBlockSelection: () => void
  discardTailDraft: () => void
  focusBlock?: (blockId: string, position?: BlockFocusPosition) => void
  onActivate?: () => void
}

const DRAG_THRESHOLD = 5

const samePointer = (
  eventPointerId: number | undefined,
  storedPointerId: number | undefined,
) =>
  eventPointerId === undefined ||
  storedPointerId === undefined ||
  eventPointerId === storedPointerId

const getBlockElements = (container: HTMLElement) => {
  const byId = new Map<string, HTMLElement>()
  container
    .querySelectorAll<HTMLElement>('[data-block-id]')
    .forEach((element) => {
      const id = element.dataset.blockId
      if (id) byId.set(id, element)
    })
  return byId
}

const getDropBoundary = (
  container: HTMLElement,
  blocks: EditorBlock[],
  clientY: number,
) => {
  const elements = getBlockElements(container)
  for (let index = 0; index < blocks.length; index += 1) {
    const rect = elements.get(blocks[index].id)?.getBoundingClientRect()
    if (!rect || rect.height <= 0) continue
    if (clientY < rect.top + rect.height / 2) return index
  }
  return blocks.length
}

const releaseCapture = (container: HTMLElement, pointerId: number | undefined) => {
  if (pointerId === undefined) return
  if (typeof container.releasePointerCapture !== 'function') return
  try {
    container.releasePointerCapture(pointerId)
  } catch {
    // 指针在释放前已被系统取消时，浏览器会抛出无效 pointerId。
  }
}

export const useBlockDragReorder = (options: BlockDragReorderOptions) => {
  const latestRef = useRef(options)
  latestRef.current = options
  const [dragState, setDragState] = useState<BlockDragState | null>(null)
  const pendingRef = useRef<PendingDrag | null>(null)
  const activeRef = useRef<ActiveDrag | null>(null)
  const suppressClickRef = useRef(false)
  const suppressTimerRef = useRef<number | null>(null)

  const clearSuppressTimer = useCallback(() => {
    if (suppressTimerRef.current === null) return
    window.clearTimeout(suppressTimerRef.current)
    suppressTimerRef.current = null
  }, [])

  const suppressNextClick = useCallback(() => {
    suppressClickRef.current = true
    clearSuppressTimer()
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false
      suppressTimerRef.current = null
    }, 0)
  }, [clearSuppressTimer])

  const consumeClickSuppression = useCallback(() => {
    if (!suppressClickRef.current) return false
    suppressClickRef.current = false
    clearSuppressTimer()
    return true
  }, [clearSuppressTimer])

  const resetDrag = useCallback(
    (suppressClick: boolean) => {
      const aboutToCancel = Boolean(pendingRef.current || activeRef.current)
      pendingRef.current = null
      const active = activeRef.current
      activeRef.current = null
      setDragState(null)
      if (active) releaseCapture(active.container, active.pointerId)
      if (suppressClick && aboutToCancel) suppressNextClick()
    },
    [suppressNextClick],
  )

  useEffect(() => () => clearSuppressTimer(), [clearSuppressTimer])

  useEffect(() => {
    if (options.enabled) return
    resetDrag(false)
  }, [options.enabled, resetDrag])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (!pendingRef.current && !activeRef.current) return
      event.preventDefault()
      event.stopPropagation()
      resetDrag(true)
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [resetDrag])

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const {
        enabled,
        blocksRef,
        tailDraftId,
      } = latestRef.current
      if (!enabled || event.button !== 0) return false
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
        return false
      }
      const target = event.target as Element | null
      const handle = target?.closest?.('.block-editor__block-handle')
      if (!handle) return false
      const row = handle.closest<HTMLElement>('[data-block-id]')
      const blockId = row?.dataset.blockId
      if (!blockId || blockId === tailDraftId) return false
      if (!blocksRef.current.some((block) => block.id === blockId)) return false
      pendingRef.current = {
        pointerId: event.pointerId,
        blockId,
        startX: event.clientX,
        startY: event.clientY,
      }
      return true
    },
    [],
  )

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = activeRef.current
      if (active) {
        if (!samePointer(event.pointerId, active.pointerId)) return false
        event.preventDefault()
        const boundary = getDropBoundary(
          active.container,
          latestRef.current.blocksRef.current,
          event.clientY,
        )
        if (boundary !== active.targetBoundary) {
          active.targetBoundary = boundary
          setDragState({
            blockIds: active.blockIds,
            targetBoundary: boundary,
          })
        }
        return true
      }
      const pending = pendingRef.current
      if (!pending || !samePointer(event.pointerId, pending.pointerId)) {
        return false
      }
      const distance = Math.hypot(
        event.clientX - pending.startX,
        event.clientY - pending.startY,
      )
      if (distance < DRAG_THRESHOLD) return false
      const currentOptions = latestRef.current
      currentOptions.onActivate?.()
      currentOptions.discardTailDraft()
      const blocks = currentOptions.blocksRef.current
      if (!blocks.some((block) => block.id === pending.blockId)) {
        pendingRef.current = null
        return false
      }
      const selected = currentOptions.selectedBlockIds.filter((id) =>
        blocks.some((block) => block.id === id),
      )
      const grouped = selected.includes(pending.blockId) ? selected : []
      const selectedIds = grouped.length ? grouped : [pending.blockId]
      if (!grouped.length && selected.length > 0) {
        currentOptions.clearBlockSelection()
      }
      const orderedIds = blocks
        .filter((block) => selectedIds.includes(block.id))
        .map((block) => block.id)
      const container = event.currentTarget
      const boundary = getDropBoundary(container, blocks, event.clientY)
      const nextActive: ActiveDrag = {
        ...pending,
        blockIds: orderedIds,
        targetBoundary: boundary,
        container,
      }
      pendingRef.current = null
      activeRef.current = nextActive
      setDragState({ blockIds: orderedIds, targetBoundary: boundary })
      if (pending.pointerId !== undefined) {
        container.setPointerCapture?.(pending.pointerId)
      }
      event.preventDefault()
      return true
    },
    [],
  )

  const onPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pending = pendingRef.current
      if (pending && samePointer(event.pointerId, pending.pointerId)) {
        pendingRef.current = null
        return false
      }
      const active = activeRef.current
      if (!active || !samePointer(event.pointerId, active.pointerId)) {
        return false
      }
      activeRef.current = null
      setDragState(null)
      releaseCapture(active.container, active.pointerId)
      suppressNextClick()
      const blocks = latestRef.current.blocksRef.current
      const boundary = Number.isFinite(event.clientY)
        ? getDropBoundary(active.container, blocks, event.clientY)
        : active.targetBoundary
      const next = moveSelectedBlocksToTarget(
        blocks,
        active.blockIds,
        boundary,
      )
      if (next !== blocks) {
        const currentOptions = latestRef.current
        currentOptions.commit(next)
        const firstId = active.blockIds[0]
        const firstBlock = firstId
          ? next.find((block) => block.id === firstId)
          : null
        if (firstId && firstBlock) {
          if (
            firstBlock.type !== 'image' &&
            firstBlock.type !== 'extension' &&
            firstBlock.type !== 'divider'
          ) {
            currentOptions.focusBlock?.(firstId, 'start')
          } else {
            requestAnimationFrame(() => {
              const row = Array.from(
                active.container.querySelectorAll<HTMLElement>(
                  '[data-block-id]',
                ),
              ).find((element) => element.dataset.blockId === firstId)
              row
                ?.querySelector<HTMLButtonElement>(
                  '.block-editor__block-handle',
                )
                ?.focus()
            })
          }
        }
      }
      return true
    },
    [suppressNextClick],
  )

  const onPointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pending = pendingRef.current
      const active = activeRef.current
      const pendingMatches =
        pending && samePointer(event.pointerId, pending.pointerId)
      const activeMatches =
        active && samePointer(event.pointerId, active.pointerId)
      if (!pendingMatches && !activeMatches) return
      resetDrag(false)
    },
    [resetDrag],
  )

  return {
    state: dragState,
    dragging: dragState !== null,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    consumeClickSuppression,
  }
}
