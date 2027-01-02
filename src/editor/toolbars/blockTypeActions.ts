import { convertActionDefinitions } from '../actions/definitions'
import type { BlockType, BlockTypeChoice, HeadingLevel } from '@/model/types'

type BlockTypeAction = {
  id: string
  label: string
  type: BlockType
  level?: HeadingLevel
  icon: (typeof convertActionDefinitions)[number]['icon']
  choice: BlockTypeChoice
}

export const blockTypeActions: BlockTypeAction[] = convertActionDefinitions
  .filter((definition) => definition.choice !== undefined)
  .map((definition) => {
    const choice = definition.choice as BlockTypeChoice
    return {
      id: definition.id,
      label: definition.label,
      type: choice.type,
      level: choice.level,
      icon: definition.icon,
      choice,
    }
  })
