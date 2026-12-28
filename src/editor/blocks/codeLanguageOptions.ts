import {
  isPlainCodeLanguage,
  normalizeCodeLanguage,
  supportedCodeLanguages,
} from '@/html/syntaxHighlight'
import type { CodeLanguageMenuOption } from '../types'
import { text } from '../text'

const INTERNAL_CODE_LANGUAGES = new Set(['clike', 'markup-templating'])

const CODE_LANGUAGE_LABELS: Record<string, string> = {
  arduino: 'Arduino',
  bash: 'Bash',
  basic: 'BASIC',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  css: 'CSS',
  diff: 'Diff',
  go: 'Go',
  ini: 'INI',
  java: 'Java',
  javascript: 'JavaScript',
  json: 'JSON',
  jsx: 'JSX',
  kotlin: 'Kotlin',
  less: 'Less',
  lua: 'Lua',
  makefile: 'Makefile',
  markdown: 'Markdown',
  markup: 'HTML',
  objectivec: 'Objective-C',
  perl: 'Perl',
  php: 'PHP',
  powershell: 'PowerShell',
  python: 'Python',
  r: 'R',
  regex: 'Regex',
  ruby: 'Ruby',
  rust: 'Rust',
  sass: 'Sass',
  scss: 'SCSS',
  sql: 'SQL',
  swift: 'Swift',
  tsx: 'TSX',
  typescript: 'TypeScript',
  vbnet: 'VB.NET',
  yaml: 'YAML',
}

// 只列用户能直接选择的语言，过滤 refractor 内部依赖语法；
// 固定按显示名排序，语言变多时也能稳定找到。
const CODE_LANGUAGE_ENTRIES = supportedCodeLanguages
  .filter((language) => !INTERNAL_CODE_LANGUAGES.has(language))
  .map((value) => ({
    value,
    label: CODE_LANGUAGE_LABELS[value] ?? value,
  }))
  .sort((left, right) =>
    left.label.localeCompare(right.label, 'en', { sensitivity: 'base' }),
  )

const CODE_LANGUAGE_LABEL_BY_VALUE = new Map(
  CODE_LANGUAGE_ENTRIES.map((entry) => [entry.value, entry.label]),
)

const resolveCodeLanguage = (language?: string | null) => {
  const raw = language?.trim() ?? ''
  const plainSelected = !raw || isPlainCodeLanguage(raw)
  const normalized = plainSelected ? undefined : normalizeCodeLanguage(raw)
  const knownValue =
    normalized && CODE_LANGUAGE_LABEL_BY_VALUE.has(normalized)
      ? normalized
      : null
  const unknownValue = plainSelected || knownValue ? null : raw
  const knownLabel = knownValue
    ? CODE_LANGUAGE_LABEL_BY_VALUE.get(knownValue)
    : undefined
  const label = plainSelected ? text.code.plainLanguage : (knownLabel ?? raw)
  return { plainSelected, knownValue, unknownValue, label }
}

export const getCodeLanguageLabel = (language?: string | null) =>
  resolveCodeLanguage(language).label

export const buildCodeLanguageMenuOptions = (language?: string | null) => {
  const { plainSelected, knownValue, unknownValue } =
    resolveCodeLanguage(language)
  const options: CodeLanguageMenuOption[] = [
    {
      value: '',
      label: text.code.plainLanguage,
      selected: plainSelected,
    },
  ]
  if (unknownValue !== null) {
    options.push({
      value: unknownValue,
      label: unknownValue,
      selected: true,
    })
  }
  for (const entry of CODE_LANGUAGE_ENTRIES) {
    options.push({
      value: entry.value,
      label: entry.label,
      selected: knownValue === entry.value,
    })
  }
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.selected),
  )
  return { options, selectedIndex }
}
