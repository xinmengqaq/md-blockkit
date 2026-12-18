import { safeLink } from './link'
import DOMPurify from 'dompurify'

export const allowedTextColors = [
  '#111827',
  '#6b7280',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#0891b2',
] as const

export const allowedBackgroundColors = [
  '#ffffff',
  '#e5e7eb',
  '#fecdd3',
  '#fed7aa',
  '#fef3c7',
  '#bbf7d0',
  '#bfdbfe',
  '#ddd6fe',
  '#fbcfe8',
  '#a5f3fc',
] as const

export const allowedHtmlTags = [
  'span',
  'u',
  'p',
  'div',
  'b',
  'strong',
  'em',
  'i',
  's',
  'del',
  'code',
  'br',
  'img',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'colgroup',
  'col',
] as const

const safeAlignments = new Set(['left', 'center', 'right'])
const safeWidth = /^(?:[1-9]\d{0,3}px|(?:100|[1-9]?\d)%)$/
const safeColor =
  /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgb|hsl)a?\([0-9a-z.,%/\s-]*\))$/
const safeBorderLineStyle = /^(?:solid|dashed|dotted|double)$/
const safeFontWeight = /^(?:normal|bold|bolder|lighter|[1-9]00)$/
const safeDimension = /^(0|([1-9]\d?(?:\.\d+)?)(px|em|rem|%))$/
const unsafeStyleValue = /(?:url\s*\(|expression\s*\(|var\s*\(|javascript:|@import|behavior\s*:|-moz-binding)/i

// 按语法而非固定色板校验：宿主自定义色板只决定工具栏选项，净化器不能把它剥掉
export const isSafeColor = (value: string) => safeColor.test(value)

const isSafeDimension = (value: string, max: number) => {
  const match = safeDimension.exec(value)
  if (!match) return false
  if (match[1] === '0') return true
  const amount = Number(match[2])
  return Number.isFinite(amount) && amount > 0 && amount <= max
}

const isSafeLengthList = (value: string, max: number) => {
  const parts = value.split(/\s+/)
  return (
    parts.length >= 1 &&
    parts.length <= 4 &&
    parts.every((part) => isSafeDimension(part, max))
  )
}

const sanitizeStyleDeclaration = (
  property: string,
  value: string,
): string | null => {
  if (
    !value ||
    unsafeStyleValue.test(property) ||
    unsafeStyleValue.test(value)
  ) {
    return null
  }
  switch (property) {
    case 'color':
    case 'background-color':
    case 'background':
      return isSafeColor(value) ? `${property}:${value}` : null
    case 'text-align':
      return safeAlignments.has(value) ? `${property}:${value}` : null
    case 'width':
      return safeWidth.test(value) ? `${property}:${value}` : null
    case 'padding':
      return isSafeLengthList(value, 48) ? `${property}:${value}` : null
    case 'border-radius':
      return isSafeLengthList(value, 64) ? `${property}:${value}` : null
    case 'font-weight':
      return safeFontWeight.test(value) ? `${property}:${value}` : null
    case 'border-left': {
      const match = /^(\S+)\s+(solid|dashed|dotted|double)\s+(.+)$/.exec(
        value,
      )
      if (!match) return null
      const [, width, lineStyle, color] = match
      return isSafeDimension(width, 24) &&
        safeBorderLineStyle.test(lineStyle) &&
        isSafeColor(color)
        ? `${property}:${value}`
        : null
    }
    default:
      return null
  }
}

const sanitizeStyle = (style: string) =>
  style
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .map((declaration) => {
      const separator = declaration.indexOf(':')
      if (separator <= 0) return null
      const property = declaration.slice(0, separator).trim().toLowerCase()
      const value = declaration.slice(separator + 1).trim().toLowerCase()
      return sanitizeStyleDeclaration(property, value)
    })
    .filter((declaration): declaration is string => Boolean(declaration))
    .join(';')

const inlineHtmlTags = [
  'span',
  'b',
  'strong',
  'em',
  'i',
  'u',
  's',
  'del',
  'code',
  'br',
] as const

const sanitizeWithTags = (
  html: string,
  tags: readonly string[],
  attrs: readonly string[],
  links = false,
) => {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: links ? [...tags, 'a'] : [...tags],
    ALLOWED_ATTR: links ? [...attrs, 'href'] : [...attrs],
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'video',
      'audio',
    ],
  })
  const document = new DOMParser().parseFromString(clean, 'text/html')

  document.body.querySelectorAll<HTMLElement>('[style]').forEach((element) => {
    const style = sanitizeStyle(element.getAttribute('style') ?? '')
    if (style) element.setAttribute('style', style)
    else element.removeAttribute('style')
  })

  document.body
    .querySelectorAll<HTMLElement>('[rowspan], [colspan]')
    .forEach((element) => {
      for (const attribute of ['rowspan', 'colspan']) {
        const value = Number(element.getAttribute(attribute))
        if (!Number.isInteger(value) || value < 1 || value > 100) {
          element.removeAttribute(attribute)
        }
      }
    })

  if (links) {
    document.body.querySelectorAll('a, [href]').forEach((node) => {
      if (!node.matches('a')) node.removeAttribute('href')
      else if (!safeLink(node.getAttribute('href'))) node.replaceWith(...node.childNodes)
    })
  }
  return document.body.innerHTML
}

export const sanitizeAuthorHtml = (html: string, links = false) =>
  sanitizeWithTags(html, allowedHtmlTags, [
    'style',
    'rowspan',
    'colspan',
    'src',
    'alt',
  ], links)

export const sanitizeInlineAuthorHtml = (html: string) =>
  sanitizeWithTags(html, inlineHtmlTags, ['style'])
