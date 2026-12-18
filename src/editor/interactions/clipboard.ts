import DOMPurify from 'dompurify'

import { sanitizeAuthorHtml } from '@/html/authorHtml'
import { inlineHtmlNodeToMarkdown } from '@/html/inlineMarkdown'
import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import {
  serializeBlocksToHtml,
  serializeBlocksToMarkdown,
} from '@/markdown/serializeMarkdown'
import { createParagraphBlock } from '@/model/blockModel'
import type { EditorBlock } from '@/model/types'

type ClipboardSource = Pick<DataTransfer, 'getData' | 'types'>

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const htmlToMarkdown = (html: string) => {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'a',
      'b',
      'blockquote',
      'br',
      'code',
      'col',
      'colgroup',
      'del',
      'div',
      'em',
      'h1',
      'h2',
      'h3',
      'h4',
      'i',
      'li',
      'ol',
      'p',
      'pre',
      's',
      'span',
      'strong',
      'table',
      'tbody',
      'td',
      'th',
      'thead',
      'tr',
      'u',
      'ul',
    ],
    ALLOWED_ATTR: [
      'checked',
      'class',
      'colspan',
      'disabled',
      'href',
      'rowspan',
      'style',
      'type',
    ],
  })
  const document = new DOMParser().parseFromString(clean, 'text/html')
  const blockToMarkdown = (element: Element): string => {
    const tag = element.tagName.toLowerCase()
    if (tag === 'table') return sanitizeAuthorHtml(element.outerHTML, true)
    if (tag === 'hr') return '---'
    if (/^h[1-4]$/.test(tag)) {
      return `${'#'.repeat(Number(tag[1]))} ${inlineHtmlNodeToMarkdown(element)}`
    }
    if (tag === 'p' && element.querySelector('img')) {
      return sanitizeAuthorHtml(element.outerHTML)
    }
    if (tag === 'blockquote') {
      return inlineHtmlNodeToMarkdown(element)
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')
    }
    if (tag === 'pre') return `\`\`\`\n${element.textContent ?? ''}\n\`\`\``
    if (tag === 'ul' || tag === 'ol') {
      return Array.from(element.children)
        .filter((child) => child.tagName.toLowerCase() === 'li')
        .map(
          (child, index) =>
            `${tag === 'ol' ? `${index + 1}.` : '-'} ${inlineHtmlNodeToMarkdown(child)}`,
        )
        .join('\n')
    }
    return inlineHtmlNodeToMarkdown(element)
  }
  return Array.from(document.body.children).map(blockToMarkdown).join('\n\n')
}

const plainTextToBlocks = (text: string): EditorBlock[] =>
  text
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .filter(Boolean)
    .map((paragraph) => ({
      ...createParagraphBlock(),
      html: paragraph.split(/\r?\n/).map(escapeHtml).join('<br>'),
    }))

const looksLikeMarkdown = (text: string) =>
  /(^|\n)\s*(?:#{1,4}\s|[-*+]\s|\d+[.)]\s|>\s|```|!\[[^\]]*\]\(|\|[^\n]+\|)/.test(
    text,
  )

export const plainTextToInlineHtml = (text: string) =>
  text.replace(/\r\n?/g, '\n').split('\n').map(escapeHtml).join('<br>')

export type ClipboardPaste = {
  blocks: EditorBlock[]
  inlineHtml: string | null
  plainText: string
}

export const getClipboardBlocks = (clipboard: ClipboardSource) => {
  const types = Array.from(clipboard.types)
  if (types.includes('text/markdown')) {
    const markdown = clipboard.getData('text/markdown').trim()
    if (markdown) return parseMarkdownToBlocks(markdown)
  }
  if (types.includes('text/html')) {
    const markdown = htmlToMarkdown(clipboard.getData('text/html')).trim()
    if (markdown) return parseMarkdownToBlocks(markdown)
  }
  const text = clipboard.getData('text/plain')
  if (text.trim() && looksLikeMarkdown(text)) return parseMarkdownToBlocks(text)
  return text.trim() ? plainTextToBlocks(text) : []
}

export const getClipboardPaste = (
  clipboard: ClipboardSource,
): ClipboardPaste => {
  const types = Array.from(clipboard.types)
  const plainText = clipboard.getData('text/plain')
  const blocks = getClipboardBlocks(clipboard)
  const singleParagraph =
    blocks.length === 1 && blocks[0]?.type === 'paragraph' ? blocks[0] : null

  if (singleParagraph) {
    const usesPlainTextOnly =
      !types.includes('text/markdown') &&
      !types.includes('text/html') &&
      !looksLikeMarkdown(plainText)
    return {
      blocks,
      inlineHtml: usesPlainTextOnly
        ? plainTextToInlineHtml(plainText)
        : singleParagraph.html,
      plainText,
    }
  }

  return { blocks, inlineHtml: null, plainText }
}


export const readClipboardSource = async (): Promise<ClipboardSource | null> => {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return null
  const clipboard = navigator.clipboard
  const data = new Map<string, string>()
  if (typeof clipboard.read === 'function') {
    try {
      const items = await clipboard.read()
      for (const item of items) {
        for (const type of item.types) {
          if (
            type !== 'text/plain' &&
            type !== 'text/html' &&
            type !== 'text/markdown'
          ) {
            continue
          }
          try {
            const blob = await item.getType(type)
            data.set(type, await blob.text())
          } catch {
            // 单个类型读取失败时继续读取其他类型
          }
        }
      }
    } catch {
      // 读取富剪贴板失败时退回纯文本读取
    }
  }
  if (data.size === 0 && typeof clipboard.readText === 'function') {
    try {
      const text = await clipboard.readText()
      if (text) data.set('text/plain', text)
    } catch {
      return null
    }
  }
  if (data.size === 0) return null
  return {
    types: Array.from(data.keys()),
    getData: (type: string) => data.get(type) ?? '',
  }
}

export const writeBlocksToClipboard = async (
  blocks: EditorBlock[],
): Promise<boolean> => {
  const markdown = serializeBlocksToMarkdown(blocks)
  const html = serializeBlocksToHtml(blocks)
  if (!markdown && !html) return false
  const clipboard = navigator.clipboard
  if (!clipboard) return false
  if (
    typeof clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([markdown], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ])
      return true
    } catch {
      // 某些浏览器不支持多类型 ClipboardItem 写入，退回纯文本 Markdown
    }
  }
  if (typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(markdown)
      return true
    } catch {
      return false
    }
  }
  return false
}
