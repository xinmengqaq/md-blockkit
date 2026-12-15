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

const SECOND_SAMPLE = `## 第二实例

在这里确认实例隔离与宿主输入框。
`

export const Playground = () => {
  const [value, setValue] = useState(SAMPLE)
  const [secondValue, setSecondValue] = useState(SECOND_SAMPLE)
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
        <h2>双实例与宿主输入框</h2>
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
          <div className="playground__instance">
            <h3>实例 B</h3>
            <DocumentEditor
              imageDrafts={drafts}
              onChange={setSecondValue}
              onImageDraftCreate={registerDraft}
              onImageDraftRelease={releaseDraft}
              placeholder="输入正文"
              value={secondValue}
            />
          </div>
        </div>
      </section>
    </main>
  )
}
