import { createContext, useContext } from 'react'

export const OverlayContext = createContext<{
  portalContainer?: HTMLElement | null
  lockPageScroll?: boolean
}>({})

export const useOverlay = () => useContext(OverlayContext)

let locks = 0
let restore: (() => void) | undefined

export const lockScroll = () => {
  if (locks++ === 0) {
    const styles = [document.body.style, document.documentElement.style]
    const previous = styles.map((style) => [
      style.overflow,
      style.getPropertyPriority('overflow'),
    ])
    styles.forEach((style) => {
      style.overflow = 'hidden'
    })
    restore = () =>
      styles.forEach((style, index) => {
        const [value, priority] = previous[index]
        style.setProperty('overflow', value, priority)
      })
  }
  return () => {
    if (--locks === 0) {
      restore?.()
      restore = undefined
    }
  }
}
