import {
  ArrowDown,
  ArrowUp,
  Code2,
  CopyPlus,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Image,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table,
} from 'lucide-react'

import { canConvertBlock, canConvertSelectedBlocks } from '@/model/conversion'
import { isBlockEmpty } from '@/model/blockModel'
import type {
  BlockTypeChoice,
  EditorBlock,
  InsertionTarget,
} from '@/model/types'
import { text } from '@/text'

import { blockActionIds, convertActionId, insertActionId } from './ids'
import type {
  ActionContext,
  ActionDefinition,
  ActionId,
} from './types'

export const sameChoice = (block: EditorBlock, choice: BlockTypeChoice) =>
  block.type === choice.type &&
  (block.type !== 'heading' || block.level === choice.level)

const getTargetBlock = (context: ActionContext) => {
  const blockId = context.blockId
  if (!blockId) return undefined
  return context.model.blocksRef.current.find((block) => block.id === blockId)
}

const getSelectedBlockIds = (context: ActionContext) =>
  context.selectedBlockIds ?? context.model.selectedBlockIds

const getSelectedBlocks = (context: ActionContext) => {
  const selectedIds = new Set(getSelectedBlockIds(context))
  return context.model.blocksRef.current.filter((block) =>
    selectedIds.has(block.id),
  )
}

const resolveInsertTarget = (
  context: ActionContext,
): InsertionTarget | null => {
  if (context.insertionTarget) {
    const exists = context.model.blocksRef.current.some(
      (block) => block.id === context.insertionTarget?.blockId,
    )
    return exists ? context.insertionTarget : null
  }
  if (context.blockId) {
    const exists = context.model.blocksRef.current.some(
      (block) => block.id === context.blockId,
    )
    return exists ? { blockId: context.blockId, position: 'after' } : null
  }
  const last = context.model.blocksRef.current.at(-1)
  return last ? { blockId: last.id, position: 'after' } : null
}

type ConvertSpec = {
  choice: BlockTypeChoice
  label: string
  shortLabel: string
  icon: ActionDefinition['icon']
}

const convertSpecs: ConvertSpec[] = [
  {
    choice: { type: 'paragraph' },
    label: text.blockMenu.convertToParagraph,
    shortLabel: text.actionShortLabels.convertParagraph,
    icon: Pilcrow,
  },
  {
    choice: { type: 'heading', level: 1 },
    label: text.blockMenu.convertToHeading1,
    shortLabel: text.actionShortLabels.convertHeading1,
    icon: Heading1,
  },
  {
    choice: { type: 'heading', level: 2 },
    label: text.blockMenu.convertToHeading2,
    shortLabel: text.actionShortLabels.convertHeading2,
    icon: Heading2,
  },
  {
    choice: { type: 'heading', level: 3 },
    label: text.blockMenu.convertToHeading3,
    shortLabel: text.actionShortLabels.convertHeading3,
    icon: Heading3,
  },
  {
    choice: { type: 'heading', level: 4 },
    label: text.blockMenu.convertToHeading4,
    shortLabel: text.actionShortLabels.convertHeading4,
    icon: Heading4,
  },
  {
    choice: { type: 'heading', level: 5 },
    label: text.blockMenu.convertToHeading5,
    shortLabel: text.actionShortLabels.convertHeading5,
    icon: Heading5,
  },
  {
    choice: { type: 'heading', level: 6 },
    label: text.blockMenu.convertToHeading6,
    shortLabel: text.actionShortLabels.convertHeading6,
    icon: Heading6,
  },
  {
    choice: { type: 'quote' },
    label: text.blockMenu.convertToQuote,
    shortLabel: text.actionShortLabels.convertQuote,
    icon: Quote,
  },
  {
    choice: { type: 'unordered-list' },
    label: text.blockMenu.convertToUnorderedList,
    shortLabel: text.actionShortLabels.convertUnorderedList,
    icon: List,
  },
  {
    choice: { type: 'ordered-list' },
    label: text.blockMenu.convertToOrderedList,
    shortLabel: text.actionShortLabels.convertOrderedList,
    icon: ListOrdered,
  },
  {
    choice: { type: 'task-list' },
    label: text.blockMenu.convertToTaskList,
    shortLabel: text.actionShortLabels.convertTaskList,
    icon: ListChecks,
  },
  {
    choice: { type: 'code' },
    label: text.blockMenu.convertToCode,
    shortLabel: text.actionShortLabels.convertCode,
    icon: Code2,
  },
]

export const convertActionDefinitions: ActionDefinition[] = convertSpecs.map(
  ({ choice, label, shortLabel, icon }) => {
    const id = convertActionId(choice)
    const isAvailable = (context: ActionContext) => {
      if (context.scope === 'selection') {
        const selectedIds = getSelectedBlockIds(context)
        if (!selectedIds.length) return false
        const blocks = context.model.blocksRef.current
        if (!canConvertSelectedBlocks(blocks, selectedIds, choice).allowed)
          return false
        return blocks.some(
          (block) =>
            selectedIds.includes(block.id) && !sameChoice(block, choice),
        )
      }
      const block = getTargetBlock(context)
      if (!block || sameChoice(block, choice)) return false
      return canConvertBlock(block, choice).allowed
    }
    return {
      id,
      label,
      shortLabel,
      icon,
      kind: 'convert' as const,
      choice,
      frequent: true,
      isAvailable,
      run: (context) => {
        if (!isAvailable(context)) return false
        if (context.scope === 'selection') {
          context.model.convertSelectedBlocks(choice)
          return true
        }
        const block = getTargetBlock(context)
        if (!block) return false
        context.model.convertBlock(block.id, choice)
        return true
      },
    }
  },
)

type InsertSpec = {
  menuLabel: string
  choice: BlockTypeChoice
  label: string
  shortLabel: string
  icon: ActionDefinition['icon']
}

export const insertSpecs: InsertSpec[] = [
  {
    choice: { type: 'paragraph' },
    menuLabel: text.insertMenu.paragraph,
    label: text.blockMenu.insertParagraph,
    shortLabel: text.actionShortLabels.insertParagraph,
    icon: Pilcrow,
  },
  {
    choice: { type: 'heading', level: 1 },
    menuLabel: text.insertMenu.heading1,
    label: text.blockMenu.insertHeading1,
    shortLabel: text.actionShortLabels.insertHeading1,
    icon: Heading1,
  },
  {
    choice: { type: 'heading', level: 2 },
    menuLabel: text.insertMenu.heading2,
    label: text.blockMenu.insertHeading2,
    shortLabel: text.actionShortLabels.insertHeading2,
    icon: Heading2,
  },
  {
    choice: { type: 'heading', level: 3 },
    menuLabel: text.insertMenu.heading3,
    label: text.blockMenu.insertHeading3,
    shortLabel: text.actionShortLabels.insertHeading3,
    icon: Heading3,
  },
  {
    choice: { type: 'heading', level: 4 },
    menuLabel: text.insertMenu.heading4,
    label: text.blockMenu.insertHeading4,
    shortLabel: text.actionShortLabels.insertHeading4,
    icon: Heading4,
  },
  {
    choice: { type: 'heading', level: 5 },
    menuLabel: text.insertMenu.heading5,
    label: text.blockMenu.insertHeading5,
    shortLabel: text.actionShortLabels.insertHeading5,
    icon: Heading5,
  },
  {
    choice: { type: 'heading', level: 6 },
    menuLabel: text.insertMenu.heading6,
    label: text.blockMenu.insertHeading6,
    shortLabel: text.actionShortLabels.insertHeading6,
    icon: Heading6,
  },
  {
    choice: { type: 'quote' },
    menuLabel: text.insertMenu.quote,
    label: text.blockMenu.insertQuote,
    shortLabel: text.actionShortLabels.insertQuote,
    icon: Quote,
  },
  {
    choice: { type: 'unordered-list' },
    menuLabel: text.insertMenu.unorderedList,
    label: text.blockMenu.insertUnorderedList,
    shortLabel: text.actionShortLabels.insertUnorderedList,
    icon: List,
  },
  {
    choice: { type: 'ordered-list' },
    menuLabel: text.insertMenu.orderedList,
    label: text.blockMenu.insertOrderedList,
    shortLabel: text.actionShortLabels.insertOrderedList,
    icon: ListOrdered,
  },
  {
    choice: { type: 'task-list' },
    menuLabel: text.insertMenu.taskList,
    label: text.blockMenu.insertTaskList,
    shortLabel: text.actionShortLabels.insertTaskList,
    icon: ListChecks,
  },
  {
    choice: { type: 'code' },
    menuLabel: text.insertMenu.code,
    label: text.blockMenu.insertCode,
    shortLabel: text.actionShortLabels.insertCode,
    icon: Code2,
  },
  {
    choice: { type: 'image' },
    menuLabel: text.insertMenu.image,
    label: text.blockMenu.insertImage,
    shortLabel: text.actionShortLabels.insertImage,
    icon: Image,
  },
  {
    choice: { type: 'table' },
    menuLabel: text.insertMenu.table,
    label: text.blockMenu.insertTable,
    shortLabel: text.actionShortLabels.insertTable,
    icon: Table,
  },
  {
    choice: { type: 'divider' },
    menuLabel: text.insertMenu.divider,
    label: text.blockMenu.insertDivider,
    shortLabel: text.actionShortLabels.insertDivider,
    icon: Minus,
  },
]

export const insertActionDefinitions: ActionDefinition[] = insertSpecs.map(
  ({ choice, label, shortLabel, icon }) => {
    const id = insertActionId(choice)
    const isAvailable = (context: ActionContext) =>
      resolveInsertTarget(context) !== null
    return {
      id,
      label,
      shortLabel,
      icon,
      kind: 'insert' as const,
      choice,
      frequent: true,
      isAvailable,
      run: (context) => {
        if (!isAvailable(context)) return false
        const target = resolveInsertTarget(context)
        if (!target) return false
        if (choice.type === 'image') {
          if (!context.openImageInsert) return false
          let origin = context.insertionOrigin
          if (context.fromInsertMenu) {
            origin = context.model.takeInsertOrigin() ?? origin
            context.model.closeInsertMenu(false)
          }
          return context.openImageInsert(target, origin)
        }
        const inserted = context.model.insertBlockAt(target, choice)
        if (inserted && context.fromInsertMenu) {
          context.model.closeInsertMenu(false)
        }
        return inserted
      },
    }
  },
)

export const blockActionDefinitions: ActionDefinition[] = [
  {
    id: blockActionIds.duplicate,
    label: text.blockMenu.duplicate,
    shortLabel: text.actionShortLabels.duplicate,
    icon: CopyPlus,
    kind: 'block',
    frequent: true,
    isAvailable: (context) => {
      if (context.scope === 'selection') {
        return getSelectedBlockIds(context).length > 0
      }
      return Boolean(getTargetBlock(context))
    },
    run: (context) => {
      if (!context.readOnly && !context.disabled) {
        if (context.scope === 'selection') {
          const selectedIds = getSelectedBlockIds(context)
          if (!selectedIds.length) return false
          context.model.duplicateSelectedBlocks()
          return true
        }
        const block = getTargetBlock(context)
        if (!block) return false
        context.model.duplicateBlocks([block.id])
        return true
      }
      return false
    },
  },
  {
    id: blockActionIds.moveUp,
    label: text.blockMenu.moveUp,
    shortLabel: text.actionShortLabels.moveUp,
    icon: ArrowUp,
    kind: 'block',
    frequent: true,
    isAvailable: (context) => {
      if (context.scope !== 'block') return false
      const block = getTargetBlock(context)
      if (!block) return false
      return (
        context.model.blocksRef.current.findIndex(
          (item) => item.id === block.id,
        ) > 0
      )
    },
    run: (context) => {
      if (!context.readOnly && !context.disabled) {
        const block = getTargetBlock(context)
        if (!block) return false
        const index = context.model.blocksRef.current.findIndex(
          (item) => item.id === block.id,
        )
        if (index <= 0) return false
        context.model.moveToolbarBlock(block.id, 'up')
        return true
      }
      return false
    },
  },
  {
    id: blockActionIds.moveDown,
    label: text.blockMenu.moveDown,
    shortLabel: text.actionShortLabels.moveDown,
    icon: ArrowDown,
    kind: 'block',
    frequent: true,
    isAvailable: (context) => {
      if (context.scope !== 'block') return false
      const block = getTargetBlock(context)
      if (!block) return false
      const blocks = context.model.blocksRef.current
      const index = blocks.findIndex((item) => item.id === block.id)
      return index >= 0 && index < blocks.length - 1
    },
    run: (context) => {
      if (!context.readOnly && !context.disabled) {
        const block = getTargetBlock(context)
        if (!block) return false
        const blocks = context.model.blocksRef.current
        const index = blocks.findIndex((item) => item.id === block.id)
        if (index < 0 || index >= blocks.length - 1) return false
        context.model.moveToolbarBlock(block.id, 'down')
        return true
      }
      return false
    },
  },
]

export const actionDefinitions: ActionDefinition[] = [
  ...convertActionDefinitions,
  ...insertActionDefinitions,
  ...blockActionDefinitions,
]

export const actionDefinitionById = new Map<ActionId, ActionDefinition>(
  actionDefinitions.map((definition) => [definition.id, definition]),
)

export const actionIdSet: ReadonlySet<string> = new Set(
  actionDefinitions.map((definition) => definition.id),
)

export const isActionAvailable = (
  actionId: ActionId,
  context: ActionContext,
) => {
  if (context.readOnly || context.disabled) return false
  const definition = actionDefinitionById.get(actionId)
  return Boolean(definition?.isAvailable(context))
}

export { getSelectedBlocks, getTargetBlock, resolveInsertTarget }
export { isBlockEmpty }
