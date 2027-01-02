import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

import { sanitizeInlineAuthorHtml } from '@/html/authorHtml'
import {
  createBlockId,
  createParagraphBlock,
  ensureNonEmptyDocument,
} from '@/model/blockModel'
import type { EditorBlock } from '@/model/types'
import type { MarkdownNode } from './ast'
import { nodeToBlocks } from './astToBlocks'
import { escapeMarkdownHtml } from './inlineToHtml'

const detailsTagPattern = /<details\b[^>]*>|<\/details\s*>/gi
const summarizePattern = /<summary\b[^>]*>([\s\S]*?)<\/summary\s*>/i
const detailsOpenAttribute = /\sopen(?=\s|=|>|\/)/i

const parseMarkdownContent = (markdown: string): EditorBlock[] => {
  if (!markdown.trim()) return []
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown)
  const root = tree as unknown as MarkdownNode
  return (root.children ?? []).flatMap((node) => nodeToBlocks(node, markdown))
}

const maskCode = (markdown: string) => {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown)
  const pieces: string[] = []
  let cursor = 0
  function visit(node: import('mdast').Nodes) {
    if (node.type === 'code' || node.type === 'inlineCode') {
      const start = node.position?.start.offset
      const end = node.position?.end.offset
      if (start === undefined || end === undefined) return
      pieces.push(markdown.slice(cursor, start), ' '.repeat(end - start))
      cursor = end
    } else if ('children' in node) node.children.forEach(visit)
  }
  visit(tree)
  return pieces.join('') + markdown.slice(cursor)
}

type DetailsFragment = {
  start: number
  end: number
  openingTag: string
  inner: string
}

const findDetailsFragments = (markdown: string): DetailsFragment[] => {
  if (!/<details\b/i.test(markdown)) return []
  const masked = maskCode(markdown)
  const fragments: DetailsFragment[] = []
  const stack: Array<{
    start: number
    openingTag: string
    innerStart: number
  }> = []
  for (const match of masked.matchAll(detailsTagPattern)) {
    const index = match.index ?? 0
    const tag = match[0]
    if (!tag.startsWith('</')) {
      stack.push({
        start: index,
        openingTag: tag,
        innerStart: index + tag.length,
      })
      continue
    }
    const open = stack.pop()
    if (!open) continue
    if (!stack.length) {
      fragments.push({
        start: open.start,
        end: index + tag.length,
        openingTag: open.openingTag,
        inner: markdown.slice(open.innerStart, index),
      })
    }
  }
  return fragments
}

function parseDetailsBlock(
  openingTag: string,
  inner: string,
): EditorBlock {
  const open = detailsOpenAttribute.test(openingTag)
  const summaryMatch = summarizePattern.exec(inner)
  const summaryHtml = summaryMatch
    ? sanitizeInlineAuthorHtml(summaryMatch[1]).trim()
    : ''
  const innerMarkdown = summaryMatch
    ? `${inner.slice(0, summaryMatch.index)}${inner.slice(summaryMatch.index + summaryMatch[0].length)}`
    : inner
  const innerBlocks = parseMarkdownWithDetails(innerMarkdown)
  return {
    id: createBlockId(),
    type: 'details',
    summaryHtml,
    ...(open ? { open: true } : {}),
    blocks: innerBlocks.length ? innerBlocks : [createParagraphBlock()],
  }
}

function parseMarkdownWithDetails(markdown: string): EditorBlock[] {
  const fragments = findDetailsFragments(markdown)
  if (!fragments.length) return parseMarkdownContent(markdown)
  const blocks: EditorBlock[] = []
  let cursor = 0
  for (const fragment of fragments) {
    if (fragment.start > cursor) {
      blocks.push(...parseMarkdownContent(markdown.slice(cursor, fragment.start)))
    }
    blocks.push(parseDetailsBlock(fragment.openingTag, fragment.inner))
    cursor = fragment.end
  }
  if (cursor < markdown.length) {
    blocks.push(...parseMarkdownContent(markdown.slice(cursor)))
  }
  return blocks
}

export const parseMarkdownToBlocks = (markdown: string): EditorBlock[] => {
  try {
    return ensureNonEmptyDocument(parseMarkdownWithDetails(markdown))
  } catch {
    return [createParagraphBlock(escapeMarkdownHtml(markdown))]
  }
}
