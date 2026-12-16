import { useSyncExternalStore } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const getQuery = () => {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return null
  }
  return window.matchMedia(REDUCED_MOTION_QUERY)
}

const subscribe = (onChange: () => void) => {
  const query = getQuery()
  if (!query) return () => {}
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }
  query.addListener?.(onChange)
  return () => query.removeListener?.(onChange)
}

// 无法读取系统偏好（SSR、测试环境）时按减少动态处理：
// 只有浏览器明确允许时才播放动画。
const getSnapshot = () => {
  const query = getQuery()
  return query ? query.matches : true
}

const getServerSnapshot = () => true

export const useReducedMotion = () =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
