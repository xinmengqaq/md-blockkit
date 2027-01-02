import {
  getLoadedEditorFeature,
  loadEditorFeature,
} from '@/lazy/features'

export type CodeLanguagePreloadResult = {
  loaded: string[]
  unsupported: string[]
  failed: string[]
}

export type CodeLanguageLoadStatus = 'loaded' | 'unsupported' | 'failed'

const SUPPORTED_CODE_LANGUAGES = [
  'clike',
  'c',
  'cpp',
  'arduino',
  'bash',
  'csharp',
  'markup',
  'css',
  'diff',
  'go',
  'ini',
  'java',
  'regex',
  'javascript',
  'json',
  'kotlin',
  'less',
  'lua',
  'makefile',
  'yaml',
  'markdown',
  'objectivec',
  'perl',
  'markup-templating',
  'php',
  'python',
  'r',
  'ruby',
  'rust',
  'sass',
  'scss',
  'sql',
  'swift',
  'typescript',
  'basic',
  'vbnet',
  'jsx',
  'tsx',
  'powershell',
] as const

export const supportedCodeLanguages: readonly string[] = Object.freeze([
  ...SUPPORTED_CODE_LANGUAGES,
])

const PLAIN_LANGUAGE_TARGET = 'plain'
const PLAIN_LANGUAGE_NAMES = ['plain', 'plaintext', 'text', 'txt'] as const

const LANGUAGE_ALIAS_GROUPS: Record<string, readonly string[]> = {
  arduino: ['ino'],
  bash: ['sh', 'shell'],
  csharp: ['cs', 'dotnet'],
  javascript: ['js'],
  json: ['webmanifest'],
  kotlin: ['kt', 'kts'],
  markup: ['atom', 'html', 'mathml', 'rss', 'ssml', 'svg', 'xml'],
  markdown: ['md'],
  objectivec: ['objc'],
  python: ['py'],
  ruby: ['rb'],
  typescript: ['ts'],
  yaml: ['yml'],
}

const LANGUAGE_LOAD_TARGETS: Record<string, string> = (() => {
  const targets: Record<string, string> = {}
  for (const language of SUPPORTED_CODE_LANGUAGES) {
    targets[language] = language
  }
  for (const [language, aliases] of Object.entries(LANGUAGE_ALIAS_GROUPS)) {
    for (const alias of aliases) targets[alias] = language
  }
  for (const language of PLAIN_LANGUAGE_NAMES) {
    targets[language] = PLAIN_LANGUAGE_TARGET
  }
  return targets
})()

const MISSING_HISTORICAL_ALIASES: Record<string, string> = {
  golang: 'go',
  htm: 'markup',
  ps1: 'powershell',
  zsh: 'bash',
}

// 兼容此前 normalizeCodeLanguage 返回完整语言名的外部预期；
// 是否支持以静态语言集合为准，不额外引入运行时语法库。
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

const ACCEPTED_LANGUAGE_NAMES = new Set(Object.keys(LANGUAGE_LOAD_TARGETS))

type LanguageRecord = {
  loaded: boolean
  promise: Promise<void> | null
  revision: number
}

const languageRecords = new Map<string, LanguageRecord>()
const highlightListeners = new Set<() => void>()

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
  if (!ACCEPTED_LANGUAGE_NAMES.has(alias)) return undefined
  return CANONICAL_LANGUAGE_NAMES[alias] ?? alias
}

export const isPlainCodeLanguage = (language?: string | null) => {
  const normalized = normalizeCodeLanguage(language)
  if (!normalized) return false
  return LANGUAGE_LOAD_TARGETS[normalized] === PLAIN_LANGUAGE_TARGET
}

const notifyHighlightListeners = () => {
  highlightListeners.forEach((listener) => listener())
}

export const subscribeCodeLanguage = (listener: () => void) => {
  highlightListeners.add(listener)
  return () => {
    highlightListeners.delete(listener)
  }
}

export const getCodeLanguageLoadedRevision = (language?: string | null) => {
  const normalized = normalizeCodeLanguage(language)
  if (!normalized) return 0
  const target = LANGUAGE_LOAD_TARGETS[normalized]
  return target ? (languageRecords.get(target)?.revision ?? 0) : 0
}

const getOrCreateLanguageRecord = (target: string) => {
  let record = languageRecords.get(target)
  if (!record) {
    record = { loaded: false, promise: null, revision: 0 }
    languageRecords.set(target, record)
  }
  return record
}

export const ensureCodeLanguage = async (
  language: string,
): Promise<CodeLanguageLoadStatus> => {
  const normalized = normalizeCodeLanguage(language)
  if (!normalized) return 'unsupported'
  const target = LANGUAGE_LOAD_TARGETS[normalized]
  if (!target) return 'unsupported'
  const record = getOrCreateLanguageRecord(target)
  if (record.loaded) return 'loaded'

  if (!record.promise) {
    const currentRecord = record
    const promise = (async () => {
      const engine = await loadEditorFeature('code-highlight')
      if (target !== PLAIN_LANGUAGE_TARGET) {
        await engine.loadCodeLanguage(target)
      }
      currentRecord.loaded = true
      currentRecord.revision += 1
      currentRecord.promise = null
      notifyHighlightListeners()
    })()
    record.promise = promise
    void promise.catch(() => {
      if (currentRecord.promise === promise) currentRecord.promise = null
    })
  }

  try {
    await record.promise
    return 'loaded'
  } catch {
    return 'failed'
  }
}

const HIGHLIGHT_CACHE_LIMIT = 200
const highlightCache = new Map<string, string>()

const cacheHighlight = (key: string, html: string) => {
  if (highlightCache.size >= HIGHLIGHT_CACHE_LIMIT) {
    const oldest = highlightCache.keys().next().value
    if (oldest !== undefined) highlightCache.delete(oldest)
  }
  highlightCache.set(key, html)
}

export const highlightCode = (code: string, language?: string | null) => {
  const normalizedLanguage = normalizeCodeLanguage(language)
  if (!normalizedLanguage) return escapeHtml(code)

  const target = LANGUAGE_LOAD_TARGETS[normalizedLanguage]
  const record = target ? languageRecords.get(target) : undefined
  const engine = getLoadedEditorFeature('code-highlight')
  if (!record?.loaded || !engine) return escapeHtml(code)

  const cacheKey = `${record.revision}\u0000${normalizedLanguage}\u0000${code}`
  const cached = highlightCache.get(cacheKey)
  if (cached !== undefined) return cached
  const html = engine.highlightCodeWithRefractor(code, normalizedLanguage)
  cacheHighlight(cacheKey, html)
  return html
}

// 渲染层按外部订阅到的 revision 取高亮；服务端快照恒为 0，
// 即使模块在服务端已经预加载语言，也只能输出转义纯文本，避免 hydration mismatch。
export const highlightCodeForRevision = (
  code: string,
  language: string | null | undefined,
  loadedRevision: number,
) => {
  if (loadedRevision <= 0) return escapeHtml(code)
  return highlightCode(code, language)
}
