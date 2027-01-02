import { toHtml } from 'hast-util-to-html'
import { refractor, type Syntax } from 'refractor/core'

type SyntaxModule = { default: Syntax }

const LANGUAGE_LOADERS: Record<string, () => Promise<SyntaxModule>> = {
  clike: () => import('refractor/clike'),
  c: () => import('refractor/c'),
  cpp: () => import('refractor/cpp'),
  arduino: () => import('refractor/arduino'),
  bash: () => import('refractor/bash'),
  csharp: () => import('refractor/csharp'),
  markup: () => import('refractor/markup'),
  css: () => import('refractor/css'),
  diff: () => import('refractor/diff'),
  go: () => import('refractor/go'),
  ini: () => import('refractor/ini'),
  java: () => import('refractor/java'),
  regex: () => import('refractor/regex'),
  javascript: () => import('refractor/javascript'),
  json: () => import('refractor/json'),
  kotlin: () => import('refractor/kotlin'),
  less: () => import('refractor/less'),
  lua: () => import('refractor/lua'),
  makefile: () => import('refractor/makefile'),
  yaml: () => import('refractor/yaml'),
  markdown: () => import('refractor/markdown'),
  objectivec: () => import('refractor/objectivec'),
  perl: () => import('refractor/perl'),
  'markup-templating': () => import('refractor/markup-templating'),
  php: () => import('refractor/php'),
  python: () => import('refractor/python'),
  r: () => import('refractor/r'),
  ruby: () => import('refractor/ruby'),
  rust: () => import('refractor/rust'),
  sass: () => import('refractor/sass'),
  scss: () => import('refractor/scss'),
  sql: () => import('refractor/sql'),
  swift: () => import('refractor/swift'),
  typescript: () => import('refractor/typescript'),
  basic: () => import('refractor/basic'),
  vbnet: () => import('refractor/vbnet'),
  jsx: () => import('refractor/jsx'),
  tsx: () => import('refractor/tsx'),
  powershell: () => import('refractor/powershell'),
}

export const loadCodeLanguage = async (language: string): Promise<void> => {
  const load = LANGUAGE_LOADERS[language]
  if (!load) throw new Error(`Unsupported code language: ${language}`)
  const syntax = (await load()).default
  refractor.register(syntax)
}

export const highlightCodeWithRefractor = (
  code: string,
  language: string,
): string => toHtml(refractor.highlight(code, language))
