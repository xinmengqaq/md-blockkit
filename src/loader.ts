export type {
  EditorFeature,
  EditorFeaturePreloadResult,
} from './lazy/featureTypes'
import type {
  EditorFeature,
  EditorFeaturePreloadResult,
} from './lazy/featureTypes'
export {
  supportedCodeLanguages,
  type CodeLanguagePreloadResult,
} from './html/syntaxHighlight'

import {
  ensureCodeLanguage,
  normalizeCodeLanguage,
  type CodeLanguagePreloadResult,
} from './html/syntaxHighlight'
import { preloadEditorFeatures as preloadFeatures } from './lazy/features'

export const preloadEditorFeatures = (
  features: readonly EditorFeature[],
): Promise<EditorFeaturePreloadResult> => preloadFeatures(features)

let editorPreload: Promise<void> | null = null

export const preloadEditor = (): Promise<void> => {
  if (!editorPreload) {
    editorPreload = import('./editor').then(
      () => undefined,
      (error: unknown) => {
        editorPreload = null
        throw error
      },
    )
  }
  return editorPreload
}

export const preloadCodeLanguages = async (
  languages: readonly string[],
): Promise<CodeLanguagePreloadResult> => {
  const unsupportedInputs: string[] = []
  const unsupportedSeen = new Set<string>()
  const uniqueLanguages: string[] = []
  const normalizedByInput: Array<{ input: string; normalized?: string }> = []

  for (const input of languages) {
    const normalized = normalizeCodeLanguage(input)
    if (!normalized) {
      if (!unsupportedSeen.has(input)) {
        unsupportedSeen.add(input)
        unsupportedInputs.push(input)
      }
      continue
    }
    if (!uniqueLanguages.includes(normalized)) {
      uniqueLanguages.push(normalized)
    }
    normalizedByInput.push({ input, normalized })
  }

  const statuses = new Map<string, string>()
  await Promise.all(
    uniqueLanguages.map(async (language) => {
      statuses.set(language, await ensureCodeLanguage(language))
    }),
  )

  const result: CodeLanguagePreloadResult = {
    loaded: [],
    unsupported: [...unsupportedInputs],
    failed: [],
  }
  const seenNormalized = new Set<string>()
  for (const { normalized } of normalizedByInput) {
    if (!normalized || seenNormalized.has(normalized)) continue
    seenNormalized.add(normalized)
    const status = statuses.get(normalized)
    if (status === 'loaded') result.loaded.push(normalized)
    else if (status === 'failed') result.failed.push(normalized)
  }
  return result
}
