import { useCallback, useState } from 'react'

import {
  DocumentEditor,
  releaseImageDraft,
  type EditorExtension,
  type EditorExtensionEntry,
  type ImageDraft,
} from '../src'

const SAMPLE = `# 文档标题

在这里写正文。选中文字后右键可设置格式，右键块可打开块操作。

- 列表项
- 再一项

> 引用也可以。

\`\`\`ts
const hello = 'world'
\`\`\`
`

const status: EditorExtension = {
  name: 'review',
  label: '审阅状态',
  create: () => '待审阅',
  render: ({ data, update, readOnly }) => (
    <button
      type="button"
      className="playground__status"
      disabled={readOnly}
      onClick={() => update(data === '待审阅' ? '已通过' : '待审阅')}
    >
      审阅状态 · {data}
    </button>
  ),
}

export const Playground = () => {
  const [value, setValue] = useState(SAMPLE)
  const [entries, setEntries] = useState<EditorExtensionEntry[]>([])
  const [revision, setRevision] = useState(0)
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
          key={revision}
          extensions={[status]}
          extensionEntries={entries}
          onExtensionChange={setEntries}
          renderBlock={(block, content) =>
            block.type === 'quote' ? (
              <div className="playground__quote">{content}</div>
            ) : (
              content
            )
          }
          className="playground__editor-instance"
          enableSearch
          imageDrafts={drafts}
          onChange={setValue}
          onImageDraftCreate={registerDraft}
          onImageDraftRelease={releaseDraft}
          placeholder="输入正文"
          showModeToggle
          value={value}
        />
      </section>
      <details>
        <summary>
          查看 Markdown（不含独立扩展块）· 扩展 {entries.length} 个
        </summary>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {value}
        </pre>
        <button type="button" onClick={() => setRevision((n) => n + 1)}>
          从正文和扩展重新打开
        </button>
      </details>
    </main>
  )
}
