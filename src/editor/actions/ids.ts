import type { BlockTypeChoice } from '@/model/types'

export const blockActionIds = {
  duplicate: 'block:duplicate',
  moveUp: 'block:move-up',
  moveDown: 'block:move-down',
} as const

export const convertActionId = (choice: BlockTypeChoice) =>
  choice.type === 'heading'
    ? `convert:heading:${choice.level ?? 1}`
    : `convert:${choice.type}`

export const insertActionId = (choice: BlockTypeChoice) =>
  choice.type === 'heading'
    ? `insert:heading:${choice.level ?? 1}`
    : `insert:${choice.type}`
