import {
  sanitizeAuthorHtml,
  sanitizeInlineAuthorHtml,
} from '@/html/authorHtml'
import { inlineHtmlToMarkdown } from '@/html/inlineMarkdown'
import { assertNever } from '@/model/assertNever'
import { getTableDimensions } from '@/model/commands'
import type { EditorBlock, TableBlock, TextAlign } from '@/model/types'
import { serializeAlignedImageHtml } from './imageHtml'

const escapeMarkdownText = (value: string) => value.replaceAll('|', '\\|')
const htmlToMarkdown = inlineHtmlToMarkdown

const alignMarker = (align: TextAlign) => {
  if (align === 'center') return ':---:'
  if (align === 'right') return '---:'
  return '---'
}

const isSimpleTable = (table: TableBlock) =>
  table.hasHeader && table.rows.length > 0 &&
  table.rows.every((row) =>
    row.every((cell, index) =>
      cell.rowspan === 1 && cell.colspan === 1 &&
      cell.align === table.rows[0][index]?.align && !/<br\b|[\r\n]/i.test(cell.html)),
  ) &&
  table.columnWidths.every((width) => !width)

const serializeGfmTable = (table: TableBlock) => {
  const columns = Math.max(...table.rows.map((row) => row.length))
  const rows = table.rows.map((row) =>
    Array.from({ length: columns }, (_, index) =>
      escapeMarkdownText(htmlToMarkdown(row[index]?.html ?? '')),
    ),
  )
  const [header, ...body] = rows
  const alignments = Array.from(
    { length: columns },
    (_, index) => table.rows[0]?.[index]?.align ?? 'left',
  )
  return [
    `| ${header.join(' | ')} |`,
    `| ${alignments.map(alignMarker).join(' | ')} |`,
    ...body.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n')
}

const serializeHtmlTable = (table: TableBlock) => {
  const columns = getTableDimensions(table).columns
  const colgroup = table.columnWidths.some(Boolean)
    ? `<colgroup>${Array.from({ length: columns }, (_, index) => {
        const width = table.columnWidths[index]
        return width ? `<col style="width:${width}">` : '<col>'
      }).join('')}</colgroup>`
    : ''
  const rowHtml = (row: TableBlock['rows'][number], tag: 'th' | 'td') =>
    `<tr>${row
      .map((cell) => {
        const attributes = [
          cell.rowspan > 1 ? `rowspan="${cell.rowspan}"` : '',
          cell.colspan > 1 ? `colspan="${cell.colspan}"` : '',
          cell.align !== 'left' ? `style="text-align:${cell.align}"` : '',
        ]
          .filter(Boolean)
          .join(' ')
        return `<${tag}${attributes ? ` ${attributes}` : ''}>${cell.html}</${tag}>`
      })
      .join('')}</tr>`
  const header =
    table.hasHeader && table.rows[0]
      ? `<thead>${rowHtml(table.rows[0], 'th')}</thead>`
      : ''
  const bodyRows = table.hasHeader ? table.rows.slice(1) : table.rows
  return sanitizeAuthorHtml(
    `<table>${colgroup}${header}<tbody>${bodyRows
      .map((row) => rowHtml(row, 'td'))
      .join('')}</tbody></table>`,
    true,
  )
}

export const codeInfo = (block: Extract<EditorBlock, { type: 'code' }>) =>
  block.language ? block.language + (block.infoSuffix ?? '') : ''

export const serializeBlock = (block: EditorBlock): string => {
  switch (block.type) {
    case 'paragraph':
      return htmlToMarkdown(block.html)
    case 'heading':
      return `${'#'.repeat(block.level)} ${htmlToMarkdown(block.html)}`
    case 'quote':
      return htmlToMarkdown(block.html)
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list': {
      const numbers: number[] = []
      const offsets = [0]
      return block.items
        .map((item) => {
          const depth = item.indent
          numbers.length = depth + 1
          numbers[depth] = (numbers[depth] ?? 0) + 1
          const marker = block.type === 'ordered-list' ? `${numbers[depth]}.` : '-'
          const offset = offsets[depth] ?? depth * 2
          offsets[depth + 1] = offset + marker.length + 1
          const task = block.type === 'task-list' ? `[${item.checked ? 'x' : ' '}] ` : ''
          return `${' '.repeat(offset)}${marker} ${task}${htmlToMarkdown(item.html)}`
        })
        .join('\n')
    }
    case 'code': {
      const info = codeInfo(block)
      const tilde = info.includes('`')
      const longest = (block.code.match(tilde ? /~+/g : /`+/g) ?? []).reduce(
        (length, run) => Math.max(length, run.length), 2)
      const fence = (tilde ? '~' : '`').repeat(longest + 1)
      return `${fence}${info}\n${block.code}\n${fence}`
    }
    case 'image':
      if (block.align === 'left' && (block.width ?? 100) === 100) {
        return `![${block.alt ?? ''}](${block.url})`
      }
      return serializeAlignedImageHtml({
        url: block.url,
        alt: block.alt ?? '',
        align: block.align,
        width: block.width ?? 100,
      })
    case 'table':
      return isSimpleTable(block)
        ? serializeGfmTable(block)
        : serializeHtmlTable(block)
    case 'details': {
      const summary = sanitizeInlineAuthorHtml(block.summaryHtml)
      const body = serializeBlocksToMarkdown(block.blocks)
      return `<details${block.open ? ' open' : ''}>\n<summary>${summary}</summary>${body ? `\n\n${body}` : ''}\n</details>`
    }
    case 'extension':
      return ''
    case 'divider':
      return '---'
    default:
      return assertNever(block)
  }
}

export const serializeBlocksToMarkdown = (blocks: EditorBlock[]) =>
  blocks.filter((block) => block.type !== 'extension').map(serializeBlock).join('\n\n').trim()


const snapshots = new WeakMap<EditorBlock[], string>()
export const serializeSnapshot = (blocks: EditorBlock[]) => {
  const cached = snapshots.get(blocks)
  if (cached !== undefined) return cached
  const markdown = serializeBlocksToMarkdown(blocks)
  snapshots.set(blocks, markdown)
  return markdown
}

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const serializeListToHtml = (
  block: Extract<EditorBlock, { type: 'unordered-list' | 'ordered-list' | 'task-list' }>,
) => {
  const tag = block.type === 'ordered-list' ? 'ol' : 'ul'
  const items = block.items.map((item) => {
    if (block.type === 'task-list') {
      return `<li><input type="checkbox"${item.checked ? ' checked' : ''} disabled> ${item.html}</li>`
    }
    return `<li>${item.html}</li>`
  })
  return `<${tag}>${items.join('')}</${tag}>`
}

const serializeBlockToHtml = (block: EditorBlock): string => {
  switch (block.type) {
    case 'paragraph':
      return `<p>${block.html}</p>`
    case 'heading':
      return `<h${block.level}>${block.html}</h${block.level}>`
    case 'quote':
      return `<blockquote>${block.html}</blockquote>`
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return serializeListToHtml(block)
    case 'code':
      return `<pre><code${block.language ? ` class="language-${escapeHtml(block.language)}"` : ''}>${escapeHtml(block.code)}</code></pre>`
    case 'image':
      return serializeAlignedImageHtml({
        url: block.url,
        alt: block.alt ?? '',
        align: block.align,
        width: block.width ?? 100,
      })
    case 'table':
      return serializeHtmlTable(block)
    case 'details':
      return `<details${block.open ? ' open' : ''}><summary>${sanitizeInlineAuthorHtml(block.summaryHtml)}</summary>${serializeBlocksToHtml(block.blocks)}</details>`
    case 'extension':
      return ''
    case 'divider':
      return '<hr>'
    default:
      return assertNever(block)
  }
}

export const serializeBlocksToHtml = (blocks: EditorBlock[]) =>
  blocks.map(serializeBlockToHtml).join('')
