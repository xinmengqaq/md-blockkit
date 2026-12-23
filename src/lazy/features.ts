import {
  isEditorFeature,
  type EditorFeature,
  type EditorFeaturePreloadResult,
} from './featureTypes'

export type { EditorFeature, EditorFeaturePreloadResult } from './featureTypes'

export type EditorFeatureModuleMap = {
  'code-highlight': typeof import('../html/highlightEngine')
  'markdown-import': typeof import('../markdown/markdownImport')
  'image-crop': typeof import('../images/crop/ImageCropDialog')
  'image-viewer': typeof import('../editor/blocks/image/ImageViewer')
  'floating-overlays': typeof import('../editor/lazy/floatingOverlays')
  'code-block': typeof import('../editor/blocks/CodeBlock')
  'table-block': typeof import('../editor/blocks/table/TableBlock')
  'image-block': typeof import('../editor/blocks/image/ImageBlock')
  'image-upload': typeof import('../editor/interactions/imageUploadRuntime')
}

const FEATURE_LOADERS: {
  [K in EditorFeature]: () => Promise<EditorFeatureModuleMap[K]>
} = {
  'code-highlight': () => import('@/html/highlightEngine'),
  'markdown-import': () => import('@/markdown/markdownImport'),
  'image-crop': () => import('@/images/crop/ImageCropDialog'),
  'image-viewer': () => import('@/editor/blocks/image/ImageViewer'),
  'floating-overlays': () => import('@/editor/lazy/floatingOverlays'),
  'code-block': () => import('@/editor/blocks/CodeBlock'),
  'table-block': () => import('@/editor/blocks/table/TableBlock'),
  'image-block': () => import('@/editor/blocks/image/ImageBlock'),
  'image-upload': () => import('@/editor/interactions/imageUploadRuntime'),
}

type AnyFeatureModule = EditorFeatureModuleMap[EditorFeature]

type FeatureEntry = {
  module: AnyFeatureModule | null
  promise: Promise<AnyFeatureModule> | null
  error: unknown | null
  listeners: Set<() => void>
}

export type EditorFeatureLoadStatus = 'idle' | 'loading' | 'loaded' | 'error'

const createFeatureEntry = (): FeatureEntry => ({
  module: null,
  promise: null,
  error: null,
  listeners: new Set(),
})

const featureEntries: Record<EditorFeature, FeatureEntry> = {
  'code-highlight': createFeatureEntry(),
  'markdown-import': createFeatureEntry(),
  'image-crop': createFeatureEntry(),
  'image-viewer': createFeatureEntry(),
  'floating-overlays': createFeatureEntry(),
  'code-block': createFeatureEntry(),
  'table-block': createFeatureEntry(),
  'image-block': createFeatureEntry(),
  'image-upload': createFeatureEntry(),
}

const notifyFeatureListeners = (entry: FeatureEntry) => {
  entry.listeners.forEach((listener) => listener())
}

export const loadEditorFeature = <K extends EditorFeature>(
  feature: K,
): Promise<EditorFeatureModuleMap[K]> => {
  const entry = featureEntries[feature]
  if (entry.module) {
    return Promise.resolve(entry.module as EditorFeatureModuleMap[K])
  }
  if (!entry.promise) {
    const hadError = entry.error !== null
    entry.error = null
    const promise = FEATURE_LOADERS[feature]().then(
      (module) => {
        entry.module = module as AnyFeatureModule
        entry.promise = null
        notifyFeatureListeners(entry)
        return module as AnyFeatureModule
      },
      (error: unknown) => {
        entry.promise = null
        entry.error = error ?? new Error('feature load failed')
        notifyFeatureListeners(entry)
        throw error
      },
    )
    entry.promise = promise
    if (hadError) notifyFeatureListeners(entry)
  }
  return entry.promise as Promise<EditorFeatureModuleMap[K]>
}

export const getLoadedEditorFeature = <K extends EditorFeature>(
  feature: K,
): EditorFeatureModuleMap[K] | null =>
  (featureEntries[feature].module as EditorFeatureModuleMap[K] | null) ??
  null

export const getEditorFeatureLoadStatus = (
  feature: EditorFeature,
): EditorFeatureLoadStatus => {
  const entry = featureEntries[feature]
  if (entry.module) return 'loaded'
  if (entry.error !== null) return 'error'
  if (entry.promise) return 'loading'
  return 'idle'
}

export const retryEditorFeature = (
  feature: EditorFeature,
): Promise<void> =>
  loadEditorFeature(feature).then(
    () => undefined,
    () => undefined,
  )

export const subscribeEditorFeature = (
  feature: EditorFeature,
  listener: () => void,
) => {
  const entry = featureEntries[feature]
  entry.listeners.add(listener)
  return () => {
    entry.listeners.delete(listener)
  }
}

export const prefetchEditorFeature = (feature: EditorFeature) => {
  void loadEditorFeature(feature).catch(() => {})
}

export const preloadEditorFeatures = async (
  features: readonly EditorFeature[],
): Promise<EditorFeaturePreloadResult> => {
  const unique: EditorFeature[] = []
  for (const feature of features) {
    if (!isEditorFeature(feature) || unique.includes(feature)) continue
    unique.push(feature)
  }
  const results = await Promise.all(
    unique.map(async (feature) => {
      try {
        await loadEditorFeature(feature)
        return { feature, loaded: true }
      } catch {
        return { feature, loaded: false }
      }
    }),
  )
  return {
    loaded: results.filter((item) => item.loaded).map((item) => item.feature),
    failed: results.filter((item) => !item.loaded).map((item) => item.feature),
  }
}
