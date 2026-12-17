import { toHtml } from 'hast-util-to-html'
import { refractor } from 'refractor'
import jsx from 'refractor/jsx'
import powershell from 'refractor/powershell'
import tsx from 'refractor/tsx'

// common 预设已包含约 36 种常见语言，并注册了它们的依赖顺序。
// 这里只补 common 未包含、但编辑器历史上支持的语言。
refractor.register(jsx)
refractor.register(tsx)
refractor.register(powershell)

const MISSING_HISTORICAL_ALIASES: Record<string, string> = {
  golang: 'go',
  htm: 'markup',
  ps1: 'powershell',
  zsh: 'bash',
}

// 兼容此前 normalizeCodeLanguage 返回完整语言名的外部预期；
// 是否支持仍以 refractor.registered 为准，不维护注册白名单。
const CANONICAL_LANGUAGE_NAMES: Record<string, string> = {
  html: 'markup',
  js: 'javascript',
  md: 'markdown',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  ts: 'typescript',
  xml: 'markup',
  yml: 'yaml',
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>]/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character] ?? character,
  )

export const normalizeCodeLanguage = (language?: string | null) => {
  const normalized = language?.trim().toLowerCase()
  if (!normalized) return undefined
  const alias = MISSING_HISTORICAL_ALIASES[normalized] ?? normalized
  if (!refractor.registered(alias)) return undefined
  return CANONICAL_LANGUAGE_NAMES[alias] ?? alias
}

export const highlightCode = (code: string, language?: string | null) => {
  const normalizedLanguage = normalizeCodeLanguage(language)

  if (!normalizedLanguage || !refractor.registered(normalizedLanguage)) {
    return escapeHtml(code)
  }

  return toHtml(refractor.highlight(code, normalizedLanguage))
}
