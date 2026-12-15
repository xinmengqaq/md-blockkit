import { useCallback, useState } from 'react'

import { DocumentEditor, releaseImageDraft, type ImageDraft } from '../src'

const SAMPLE = `# 文档标题

在这里写正文。选中文字会出现工具条。

- 列表项
- 再一项

> 引用也可以。

\`\`\`ts
const hello = 'world'
\`\`\`
`

// 窄栏基线样例：六列表格与长代码行用于检查宿主是否被撑宽。
const NARROW_SAMPLE = `## 窄栏样例

| 列一 | 列二 | 列三 | 列四 | 列五 | 列六 |
| --- | --- | --- | --- | --- | --- |
| 内容 | 内容 | 内容 | 内容 | 内容 | 内容 |

\`\`\`ts
const longLine = '这是一段很长的代码行，用来检查窄栏中的代码块是否会把宿主页面撑出横向滚动条'
\`\`\`

窄栏里继续写正文。
`

export const Playground = () => {
  const [value, setValue] = useState(SAMPLE)
  const [narrowValue, setNarrowValue] = useState(NARROW_SAMPLE)
  const [drafts, setDrafts] = useState(() => new Map<string, ImageDraft>())

  const registerDraft = useCallback((draft: ImageDraft) => {
    setDrafts((current) => {
      const next = new Map(current)
      next.set(draft.previewUrl, draft)
      return next
    })
  }, [])

  const releaseDraft = useCallback((previewUrl: string) => {
    setDrafts((current) => {
      const draft = current.get(previewUrl)
      if (draft) releaseImageDraft(draft)
      const next = new Map(current)
      next.delete(previewUrl)
      return next
    })
  }, [])

  return (
    <main className="playground">
      <header className="playground__header">
        <h1>md-blockkit</h1>
        <p>按块编辑。图片先留在本地预览。</p>
      </header>
      <section className="playground__editor">
        <DocumentEditor
          imageDrafts={drafts}
          onChange={setValue}
          onImageDraftCreate={registerDraft}
          onImageDraftRelease={releaseDraft}
          placeholder="输入正文"
          value={value}
        />
      </section>
      <section className="playground__sandbox">
        <h2>双实例与 375px 窄栏</h2>
        <p>
          两个实例共用同一宿主页面。先在宿主输入框里打字，再分别操作两个编辑器，
          确认快捷键、撤销和焦点只作用于当前实例。
        </p>
        <input
          aria-label="宿主输入框"
          className="playground__host-input"
          placeholder="宿主输入框：在此输入不应被编辑器抢占"
        />
        <div className="playground__instances">
          <div className="playground__instance playground__instance--narrow">
            <h3>实例 B · 375px 窄栏</h3>
            <DocumentEditor
              imageDrafts={drafts}
              onChange={setNarrowValue}
              onImageDraftCreate={registerDraft}
              onImageDraftRelease={releaseDraft}
              placeholder="输入正文"
              value={narrowValue}
            />
          </div>
        </div>
      </section>
    </main>
  )
}
