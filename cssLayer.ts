import type { Plugin as PostcssPlugin, Result, Root } from 'postcss'

// 库样式全部放进低优先级层：宿主和主题的未分层 CSS 不需要靠权重或加载顺序就能覆盖。
export const cssLayerPostcssPlugin: PostcssPlugin = {
  postcssPlugin: 'md-blockkit-css-layer',
  Once(root: Root, { result }: { result: Result }) {
    if (root.nodes.length === 0) return
    const from = result.opts.from?.replaceAll('\\', '/') ?? ''
    if (from.includes('/playground/')) return
    const nodes = root.nodes.slice()
    root.removeAll()
    root.append({ name: 'layer', params: 'md-blockkit', nodes })
  },
}
