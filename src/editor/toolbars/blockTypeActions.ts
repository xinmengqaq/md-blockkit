import {
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  List,
  ListChecks,
  ListOrdered,
  Pilcrow,
  Quote,
} from 'lucide-react'

import type { BlockType, HeadingLevel } from '@/model/types'
import { text } from '../text'

export const blockTypeActions = [
  { label: text.blockMenu.convertToParagraph, type: 'paragraph', icon: Pilcrow },
  {
    label: text.blockMenu.convertToHeading1,
    type: 'heading',
    level: 1,
    icon: Heading1,
  },
  {
    label: text.blockMenu.convertToHeading2,
    type: 'heading',
    level: 2,
    icon: Heading2,
  },
  {
    label: text.blockMenu.convertToHeading3,
    type: 'heading',
    level: 3,
    icon: Heading3,
  },
  {
    label: text.blockMenu.convertToHeading4,
    type: 'heading',
    level: 4,
    icon: Heading4,
  },
  { label: text.blockMenu.convertToQuote, type: 'quote', icon: Quote },
  {
    label: text.blockMenu.convertToUnorderedList,
    type: 'unordered-list',
    icon: List,
  },
  {
    label: text.blockMenu.convertToOrderedList,
    type: 'ordered-list',
    icon: ListOrdered,
  },
  {
    label: text.blockMenu.convertToTaskList,
    type: 'task-list',
    icon: ListChecks,
  },
] satisfies Array<{
  label: string
  type: BlockType
  level?: HeadingLevel
  icon: typeof Pilcrow
}>
