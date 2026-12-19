import {
  useEffect,
  useLayoutEffect,
  type DependencyList,
  type EffectCallback,
} from 'react'

export const useIsomorphicLayoutEffect = (
  effect: EffectCallback,
  deps?: DependencyList,
) => {
  const run: typeof useEffect =
    typeof window === 'undefined' ? useEffect : useLayoutEffect
  run(effect, deps)
}
