import DOMPurify from 'dompurify'

import { sanitizeAuthorHtml } from '@/html/authorHtml'
import { inlineHtmlNodeToMarkdown } from '@/html/inlineMarkdown'
import { escapeHtml, plainTextToInlineHtml } from '@/html/plainText'
import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import {
  serializeBlocksToHtml,
  serializeBlocksToMarkdown,
} from '@/markdown/serializeMarkdown'
import { cloneBlockWithNewIds, createParagraphBlock } from '@/model/blockModel'
import type { EditorBlock } from '@/model/types'

export type ExtensionClipboard = { token: string; blocks: EditorBlock[] }

type ClipboardSource = Pick<DataTransfer, 'getData' | 'types'>

type HtmlLiteralEscaper = {
  encode: (value: string) => string
  restore: (html: string) => string
}

const createHtmlLiteralEscaper = (
  sourceHtml: string,
  sourceText: string,
): HtmlLiteralEscaper => {
  let prefix = 'mbkliteral'
  while (sourceHtml.includes(prefix) || sourceText.includes(prefix)) {
    prefix += 'x'
  }
  const chars: string[] = []
  const tokens = new Map<string, string>()
  const encodeChar = (char: string) => {
    const existing = tokens.get(char)
    if (existing) return existing
    const token = `${prefix}${chars.length}z`
    chars.push(char)
    tokens.set(char, token)
    return token
  }
  const isSafeLiteralChar = (char: string) => {
    const code = char.charCodeAt(0)
    return (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      code === 0x20 ||
      (code >= 0x30 && code <= 0x39) ||
      (code >= 0x41 && code <= 0x5a) ||
      (code >= 0x61 && code <= 0x7a) ||
      code > 0x7f
    )
  }
  const encode = (value: string) =>
    Array.from(value, (char) =>
      isSafeLiteralChar(char) ? char : encodeChar(char),
    ).join('')
  const tokenPattern = new RegExp(`${prefix}(\\d+)z`, 'g')
  const restore = (html: string) => {
    if (!chars.length || !html.includes(prefix)) return html
    const document = new DOMParser().parseFromString(html, 'text/html')
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    )
    const textNodes: Text[] = []
    let node = walker.nextNode()
    while (node) {
      textNodes.push(node as Text)
      node = walker.nextNode()
    }
    for (const textNode of textNodes) {
      const value = textNode.nodeValue ?? ''
      if (!value.includes(prefix)) continue
      textNode.nodeValue = value.replace(
        tokenPattern,
        (_match, index: string) => chars[Number(index)] ?? '',
      )
    }
    return document.body.innerHTML
  }
  return { encode, restore }
}

const restoreBlocksHtml = (
  blocks: EditorBlock[],
  restore: (html: string) => string,
): EditorBlock[] =>
  blocks.map((block) => {
    switch (block.type) {
      case 'paragraph':
      case 'quote':
      case 'heading':
        return { ...block, html: restore(block.html) }
      case 'unordered-list':
      case 'ordered-list':
      case 'task-list':
        return {
          ...block,
          items: block.items.map((item) => ({
            ...item,
            html: restore(item.html),
          })),
        }
      case 'table':
        return {
          ...block,
          rows: block.rows.map((row) =>
            row.map((cell) => ({ ...cell, html: restore(cell.html) })),
          ),
        }
      case 'details':
        return {
          ...block,
          summaryHtml: restore(block.summaryHtml),
          blocks: restoreBlocksHtml(block.blocks, restore),
        }
      default:
        return block
    }
  })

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
      'h5',
      'h6',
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
  const literalEscaper = createHtmlLiteralEscaper(
    html,
    document.body.textContent ?? '',
  )
  const encodeLiteralText = literalEscaper.encode
  const blockTags = new Set([
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'blockquote',
    'pre',
    'ul',
    'ol',
    'li',
    'table',
    'div',
    'hr',
  ])
  const blockToMarkdown = (element: Element): string => {
    const tag = element.tagName.toLowerCase()
    if (tag === 'table') return sanitizeAuthorHtml(element.outerHTML, true)
    if (tag === 'hr') return '---'
    if (/^h[1-6]$/.test(tag)) {
      return `${'#'.repeat(Number(tag[1]))} ${inlineHtmlNodeToMarkdown(element, { encodeLiteralText })}`
    }
    if (tag === 'p' && element.querySelector('img')) {
      return sanitizeAuthorHtml(element.outerHTML)
    }
    if (tag === 'blockquote') {
      return inlineHtmlNodeToMarkdown(element, { encodeLiteralText })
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
            `${tag === 'ol' ? `${index + 1}.` : '-'} ${inlineHtmlNodeToMarkdown(child, { encodeLiteralText })}`,
        )
        .join('\n')
    }
    return inlineHtmlNodeToMarkdown(element, { encodeLiteralText })
  }
  const blocks: string[] = []
  let inlineMarkdown = ''
  const flushInline = () => {
    if (!inlineMarkdown) return
    const markdown = inlineMarkdown.trim()
    if (markdown) blocks.push(markdown)
    inlineMarkdown = ''
  }
  for (const node of Array.from(document.body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      inlineMarkdown += inlineHtmlNodeToMarkdown(node, { encodeLiteralText })
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue
    const element = node as Element
    if (blockTags.has(element.tagName.toLowerCase())) {
      flushInline()
      const markdown = blockToMarkdown(element).trim()
      if (markdown) blocks.push(markdown)
    } else {
      inlineMarkdown += inlineHtmlNodeToMarkdown(element, {
        encodeLiteralText,
      })
    }
  }
  flushInline()
  return { markdown: blocks.join('\n\n'), restore: literalEscaper.restore }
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

export { plainTextToInlineHtml }

export type ClipboardPaste = {
  blocks: EditorBlock[]
  inlineHtml: string | null
  plainText: string
}

export const getClipboardBlocks = (clipboard: ClipboardSource, local?: ExtensionClipboard | null) => {
  if (local && clipboard.getData('text/html').includes(`data-mbk-copy="${local.token}"`)) {
    return local.blocks.map(cloneBlockWithNewIds)
  }
  const types = Array.from(clipboard.types)
  if (types.includes('text/markdown')) {
    const markdown = clipboard.getData('text/markdown').trim()
    if (markdown) return parseMarkdownToBlocks(markdown)
  }
  if (types.includes('text/html')) {
    const { markdown, restore } = htmlToMarkdown(
      clipboard.getData('text/html'),
    )
    const trimmed = markdown.trim()
    if (trimmed) {
      return restoreBlocksHtml(parseMarkdownToBlocks(trimmed), restore)
    }
  }
  const text = clipboard.getData('text/plain')
  if (text.trim() && looksLikeMarkdown(text)) return parseMarkdownToBlocks(text)
  return text.trim() ? plainTextToBlocks(text) : []
}

export const getClipboardPaste = (
  clipboard: ClipboardSource,
  local?: ExtensionClipboard | null,
): ClipboardPaste => {
  const types = Array.from(clipboard.types)
  const plainText = clipboard.getData('text/plain')
  const blocks = getClipboardBlocks(clipboard, local)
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
  local?: ExtensionClipboard,
): Promise<boolean> => {
  if (!local && blocks.some((block) => block.type === 'extension')) return false
  const markdown = serializeBlocksToMarkdown(blocks)
  const body = serializeBlocksToHtml(blocks)
  const html = local ? `<div data-mbk-copy="${local.token}">${body}</div>` : body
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
  if (local) return false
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
