import type { LucideIcon } from 'lucide-react'

import type { BlockTypeChoice, InsertionTarget } from '@/model/types'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'
import type { BlockEditorModel } from '../useBlockEditorModel'

export type ActionId = string

export type ActionScope = 'block' | 'selection'

export type ActionContext = {
  model: BlockEditorModel
  readOnly: boolean
  disabled: boolean
  scope: ActionScope
  blockId?: string | null
  selectedBlockIds?: string[]
  insertionTarget?: InsertionTarget
  insertionOrigin?: BlockFocusSnapshot | null
  fromInsertMenu?: boolean
  openImageInsert?: (
    target?: InsertionTarget,
    origin?: BlockFocusSnapshot | null,
  ) => Promise<boolean>
}

export type ActionDefinition = {
  id: ActionId
  label: string
  shortLabel: string
  icon: LucideIcon
  kind: 'convert' | 'insert' | 'block'
  choice?: BlockTypeChoice
  frequent: boolean
  isAvailable: (context: ActionContext) => boolean
  run: (context: ActionContext) => void | boolean | Promise<boolean>
}

export type ActionDispatchInput = {
  scope?: ActionScope
  blockId?: string | null
  selectedBlockIds?: string[]
  insertionTarget?: InsertionTarget
  insertionOrigin?: BlockFocusSnapshot | null
  fromInsertMenu?: boolean
}

export type ActionDispatch = (
  actionId: ActionId,
  input?: ActionDispatchInput,
) => boolean | Promise<boolean>

export type ActionObserver = {
  record: (actionId: ActionId, now: number) => void
}
