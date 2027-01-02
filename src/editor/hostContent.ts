// 宿主可把原生内容嵌在自己的组件里，事件归最近的渲染边界。
export const isHostContent = (target: EventTarget | null) =>
  target instanceof Element &&
  target
    .closest(
      '.block-editor__host-content, [data-editor-input], [data-details-summary-input], .block-editor__code, .block-editor__image, .block-editor__table-wrap, .block-editor__details, .block-editor',
    )
    ?.classList.contains('block-editor__host-content')
