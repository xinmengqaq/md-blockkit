import { useEffect, useLayoutEffect, useRef } from 'react'

// 可编辑区域的 HTML 同步：本地输入提交后 DOM 已经是新内容，
// 只有真正的外部替换（撤销、外部值、格式命令）才需要写回 innerHTML。
// 初始 HTML 仍交给 React 输出，保证服务端渲染和首屏内容完整；
// dangerouslySetInnerHTML 对象保持同一引用，避免相同内容在重渲染时覆盖节点。
export const useSyncedEditableHtml = <Element extends HTMLElement>(
  html: string,
) => {
  const ref = useRef<Element>(null)
  const dangerouslySetInnerHTMLRef = useRef({ __html: html })
  const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

  useLayout(() => {
    const editable = ref.current
    if (editable && editable.innerHTML !== html) {
      editable.innerHTML = html
    }
  }, [html])

  return {
    ref,
    dangerouslySetInnerHTML: dangerouslySetInnerHTMLRef.current,
  }
}
