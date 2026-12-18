import type { BlockTypeChoice } from '@/model/types'

const markdownBlockShortcuts: Record<string, BlockTypeChoice> = {
  '# ': { type: 'heading', level: 1 },
  '## ': { type: 'heading', level: 2 },
  '### ': { type: 'heading', level: 3 },
  '- ': { type: 'unordered-list' },
  '1. ': { type: 'ordered-list' },
  '- [ ] ': { type: 'task-list' },
  '> ': { type: 'quote' },
  '```': { type: 'code' },
  '---': { type: 'divider' },
}

export const getMarkdownBlockShortcut = (text: string) =>
  markdownBlockShortcuts[text.replaceAll('\u00a0', ' ')]
