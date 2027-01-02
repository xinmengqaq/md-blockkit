import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'

import {
  getEditorFeatureLoadStatus,
  getLoadedEditorFeature,
  loadEditorFeature,
  retryEditorFeature,
  subscribeEditorFeature,
  type EditorFeature,
  type EditorFeatureLoadStatus,
  type EditorFeatureModuleMap,
} from './features'

export type EditorFeatureState<K extends EditorFeature> = {
  module: EditorFeatureModuleMap[K] | null
  status: EditorFeatureLoadStatus
  retry: () => void
}

const getServerFeatureStatus = (): EditorFeatureLoadStatus => 'idle'

export const useEditorFeatureState = <K extends EditorFeature>(
  feature: K,
  enabled = true,
): EditorFeatureState<K> => {
  const subscribe = useCallback(
    (listener: () => void) => subscribeEditorFeature(feature, listener),
    [feature],
  )
  const getSnapshot = useCallback(
    () => getEditorFeatureLoadStatus(feature),
    [feature],
  )
  const status = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerFeatureStatus,
  )
  const module =
    status === 'loaded' ? getLoadedEditorFeature(feature) : null
  const retry = useCallback(() => {
    void retryEditorFeature(feature)
  }, [feature])
  const wasEnabledRef = useRef(enabled)

  useEffect(() => {
    const reenabled = enabled && !wasEnabledRef.current
    wasEnabledRef.current = enabled
    if (!enabled) return
    if (status === 'idle' || (reenabled && status === 'error')) {
      void loadEditorFeature(feature).catch(() => {})
    }
  }, [enabled, feature, status])

  return { module, status, retry }
}

export const useEditorFeature = <K extends EditorFeature>(
  feature: K,
  enabled = true,
): EditorFeatureModuleMap[K] | null =>
  useEditorFeatureState(feature, enabled).module
