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

// 按语法而非固定色板校验：宿主自定义色板只决定工具栏选项，净化器不能把它剥掉
export const isSafeColor = (value: string) => safeColor.test(value)

const sanitizeStyle = (style: string) =>
  style
    .split(';')
    .map((declaration) =>
      declaration.split(':', 2).map((value) => value.trim()),
    )
    .filter(([name, value]) => {
      const property = name.toLowerCase()
      const normalized = value?.toLowerCase()
      if (!normalized) return false
      if (property === 'color' || property === 'background-color') {
        return isSafeColor(normalized)
      }
      if (property === 'text-align') return safeAlignments.has(normalized)
      return property === 'width' && safeWidth.test(normalized)
    })
    .map(([name, value]) => `${name.toLowerCase()}:${value.toLowerCase()}`)
    .join(';')

export const sanitizeAuthorHtml = (html: string) => {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...allowedHtmlTags],
    ALLOWED_ATTR: ['style', 'rowspan', 'colspan', 'src', 'alt'],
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

  return document.body.innerHTML
}
