import { flip, offset, shift, size } from '@floating-ui/react-dom'

const MENU_VIEWPORT_PADDING = 8
const MENU_MAX_HEIGHT = 480

export const createMenuMiddleware = (offsetValue: number) => [
  offset(offsetValue),
  flip({ padding: MENU_VIEWPORT_PADDING }),
  shift({ padding: MENU_VIEWPORT_PADDING, crossAxis: true }),
  size({
    padding: MENU_VIEWPORT_PADDING,
    apply({ availableHeight, elements }) {
      const maxHeight = Number.isFinite(availableHeight)
        ? Math.max(
            0,
            Math.min(MENU_MAX_HEIGHT, Math.floor(availableHeight)),
          )
        : MENU_MAX_HEIGHT
      elements.floating.style.maxHeight = `${maxHeight}px`
      elements.floating.style.overflowY = 'auto'
    },
  }),
]

export const contextMenuMiddleware = createMenuMiddleware(2)
export const submenuMiddleware = createMenuMiddleware(6)
