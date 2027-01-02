import type { LucideIcon } from 'lucide-react'

import type { BlockTypeChoice } from '@/model/types'
import { text } from '@/text'
import {
  convertActionDefinitions,
  insertActionDefinitions,
} from './definitions'
import type { ActionDefinition } from './types'

export type SlashMenuGroupKey = 'headings' | 'text' | 'content'

export type SlashMenuItem = {
  key: string
  label: string
  icon: LucideIcon
  group: SlashMenuGroupKey
  index: number
} & ({ choice: BlockTypeChoice } | { run: () => void })

export type SlashMenuGroup = {
  key: SlashMenuGroupKey
  label: string
  items: SlashMenuItem[]
}

const choiceKey = (choice: BlockTypeChoice) =>
  choice.type === 'heading'
    ? `heading:${choice.level ?? 1}`
    : choice.type

const actionByChoice = new Map<string, ActionDefinition>()
for (const definition of [
  ...convertActionDefinitions,
  ...insertActionDefinitions,
]) {
  if (definition.choice) {
    actionByChoice.set(choiceKey(definition.choice), definition)
  }
}

const getAction = (choice: BlockTypeChoice): ActionDefinition => {
  const action = actionByChoice.get(choiceKey(choice))
  if (!action) {
    throw new Error(`missing action definition for ${choiceKey(choice)}`)
  }
  return action
}

type RawItem = {
  key: string
  choice: BlockTypeChoice
  label: string
  icon: LucideIcon
}

const rawItem = (
  key: string,
  choice: BlockTypeChoice,
  label: string,
): RawItem => ({
  key,
  choice,
  label,
  icon: getAction(choice).icon,
})

const groupDefinitions: Array<{
  key: SlashMenuGroupKey
  label: string
  items: RawItem[]
}> = [
  {
    key: 'headings',
    label: text.slashMenu.groups.headings,
    items: [
      rawItem(
        'heading-1',
        { type: 'heading', level: 1 },
        text.insertMenu.heading1,
      ),
      rawItem(
        'heading-2',
        { type: 'heading', level: 2 },
        text.insertMenu.heading2,
      ),
      rawItem(
        'heading-3',
        { type: 'heading', level: 3 },
        text.insertMenu.heading3,
      ),
      rawItem(
        'heading-4',
        { type: 'heading', level: 4 },
        text.insertMenu.heading4,
      ),
      rawItem(
        'heading-5',
        { type: 'heading', level: 5 },
        text.insertMenu.heading5,
      ),
      rawItem(
        'heading-6',
        { type: 'heading', level: 6 },
        text.insertMenu.heading6,
      ),
    ],
  },
  {
    key: 'text',
    label: text.slashMenu.groups.text,
    items: [
      rawItem('quote', { type: 'quote' }, text.insertMenu.quote),
      rawItem(
        'unordered-list',
        { type: 'unordered-list' },
        text.insertMenu.unorderedList,
      ),
      rawItem(
        'ordered-list',
        { type: 'ordered-list' },
        text.insertMenu.orderedList,
      ),
      rawItem(
        'task-list',
        { type: 'task-list' },
        text.insertMenu.taskList,
      ),
      rawItem('code', { type: 'code' }, text.insertMenu.code),
    ],
  },
  {
    key: 'content',
    label: text.slashMenu.groups.content,
    items: [
      rawItem('table', { type: 'table' }, text.insertMenu.table),
      rawItem('image', { type: 'image' }, text.insertMenu.image),
      rawItem('divider', { type: 'divider' }, text.insertMenu.divider),
    ],
  },
]

const items: SlashMenuItem[] = []
const groups: SlashMenuGroup[] = groupDefinitions.map((group) => {
  const groupItems = group.items.map((item) => {
    const next: SlashMenuItem = {
      ...item,
      group: group.key,
      index: items.length,
    }
    items.push(next)
    return next
  })
  return {
    key: group.key,
    label: group.label,
    items: groupItems,
  }
})

export const slashMenuGroups: readonly SlashMenuGroup[] = groups
export const slashMenuItems: readonly SlashMenuItem[] = items
