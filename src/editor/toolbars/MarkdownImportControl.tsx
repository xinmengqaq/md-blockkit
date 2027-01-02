import { FileUp } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { ConfirmDialog } from '@/ui'
import { useEnterMotion } from '@/motion'
import { loadEditorFeature } from '@/lazy/features'
import type { MarkdownImportReport } from '@/markdown/markdownImport'
import { text } from '@/text'

import { validateWithHost } from '../interactions/imageFilePolicy'
import type { ValidateFile } from '../types'

type MarkdownImportControlProps = {
  currentContent: string | (() => string)
  disabled?: boolean
  validateFile?: ValidateFile
  documentRevision?: number
  onImport: (content: string) => void
}

type PendingImport = {
  content: string
  fileName: string
  report: MarkdownImportReport
}

type ImportFeedback = {
  type: 'error' | 'success'
  message: string
}

const REPORT_ITEM_LIMIT = 5

const ReportList = ({ items }: { items: string[] }) => {
  if (!items.length) return null
  const visible = items.slice(0, REPORT_ITEM_LIMIT)
  const rest = items.length - visible.length
  return (
    <ul className="block-editor__markdown-import-report">
      {visible.map((item) => (
        <li key={item}>
          <code>{item}</code>
        </li>
      ))}
      {rest > 0 ? (
        <li className="block-editor__markdown-import-more">
          {text.markdownImport.moreItems(rest)}
        </li>
      ) : null}
    </ul>
  )
}

export const MarkdownImportControl = ({
  currentContent,
  disabled,
  validateFile,
  documentRevision,
  onImport,
}: MarkdownImportControlProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  const [feedback, setFeedback] = useState<ImportFeedback | null>(null)
  const feedbackRef = useEnterMotion<HTMLParagraphElement>('inline', {
    active: Boolean(feedback),
  })
  const disabledRef = useRef(disabled)
  const validateFileRef = useRef(validateFile)
  const currentContentRef = useRef(currentContent)
  const documentRevisionRef = useRef(documentRevision)
  const previousContentRef = useRef(currentContent)
  const previousRevisionRef = useRef(documentRevision)
  const readVersionRef = useRef(0)
  disabledRef.current = disabled
  validateFileRef.current = validateFile
  currentContentRef.current = currentContent
  documentRevisionRef.current = documentRevision

  useEffect(() => {
    if (!disabled) return
    readVersionRef.current += 1
    setPendingImport(null)
    setFeedback(null)
  }, [disabled])

  useEffect(() => {
    if (previousRevisionRef.current === documentRevision) return
    previousRevisionRef.current = documentRevision
    readVersionRef.current += 1
    setPendingImport(null)
  }, [documentRevision])

  useEffect(() => {
    if (previousContentRef.current === currentContent) return
    previousContentRef.current = currentContent
    if (documentRevision !== undefined) return
    readVersionRef.current += 1
    setPendingImport(null)
  }, [currentContent, documentRevision])

  const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect
  useLayout(
    () => () => {
      readVersionRef.current += 1
    },
    [],
  )

  const applyImport = (nextImport: PendingImport) => {
    if (disabledRef.current) return
    onImport(nextImport.content)
    setPendingImport(null)
    setFeedback({
      type: 'success',
      message: text.markdownImport.imported(nextImport.fileName),
    })
  }

  const getContent = () => typeof currentContentRef.current === 'function'
    ? currentContentRef.current() : currentContentRef.current

  const isStillCurrent = (
    readVersion: number,
    startContent: string,
  ) =>
    !disabledRef.current &&
    readVersion === readVersionRef.current &&
    getContent() === startContent &&
    (documentRevision === undefined ||
      documentRevisionRef.current === documentRevision)

  const selectFile = async (file: File) => {
    if (disabledRef.current) return
    const readVersion = ++readVersionRef.current
    const startContent = getContent()
    setFeedback(null)
    try {
      if (!file.name.toLowerCase().endsWith('.md')) {
        throw new Error(text.markdownImport.extensionError)
      }
      if (validateFileRef.current) {
        const validation = await validateWithHost(
          validateFileRef.current,
          { file, purpose: 'markdown', action: 'import' },
          {
            defaultReason: text.markdownImport.defaultReject,
            failureReason: text.markdownImport.validationFailed,
          },
        )
        if (!isStillCurrent(readVersion, startContent)) return
        if (!validation.allowed) {
          setFeedback({ type: 'error', message: validation.reason })
          return
        }
      }
      const markdownImport = await loadEditorFeature('markdown-import').catch(
        () => null,
      )
      if (!isStillCurrent(readVersion, startContent)) return
      if (!markdownImport) {
        throw new Error(text.markdownImport.readError)
      }
      const { content, report } = await markdownImport.readMarkdownFileWithReport(
        file,
      )
      if (!isStillCurrent(readVersion, startContent)) return
      const nextImport = { content, fileName: file.name, report }
      if (startContent.trim()) {
        setPendingImport(nextImport)
      } else {
        applyImport(nextImport)
      }
    } catch (error) {
      if (!isStillCurrent(readVersion, startContent)) return
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : text.markdownImport.readError,
      })
    }
  }

  const description = pendingImport ? (
    <div className="block-editor__markdown-import-confirm">
      <p>{text.markdownImport.description(pendingImport.fileName)}</p>
      {pendingImport.report.removedImages.length > 0 ? (
        <section>
          <p>
            {text.markdownImport.removedImages(
              pendingImport.report.removedImages.length,
            )}
          </p>
          <ReportList items={pendingImport.report.removedImages} />
        </section>
      ) : null}
      {pendingImport.report.wikiLinks.length > 0 ? (
        <section>
          <p>
            {text.markdownImport.convertedWiki(
              pendingImport.report.wikiLinks.length,
            )}
          </p>
          <ReportList items={pendingImport.report.wikiLinks} />
        </section>
      ) : null}
      {pendingImport.report.callouts.length > 0 ? (
        <section>
          <p>
            {text.markdownImport.convertedCallouts(
              pendingImport.report.callouts.length,
            )}
          </p>
          <ReportList items={pendingImport.report.callouts} />
        </section>
      ) : null}
    </div>
  ) : (
    ''
  )

  return (
    <div className="block-editor__markdown-import">
      <input
        ref={inputRef}
        accept=".md,text/markdown"
        aria-label={text.markdownImport.selectLabel}
        className="block-editor__visually-hidden"
        disabled={disabled}
        type="file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file && !disabledRef.current) void selectFile(file)
        }}
      />
      <button
        aria-label={text.markdownImport.trigger}
        disabled={disabled}
        title={text.markdownImport.trigger}
        type="button"
        onClick={() => {
          void loadEditorFeature('markdown-import').catch(() => {})
          inputRef.current?.click()
        }}
      >
        <FileUp aria-hidden="true" />
      </button>
      {feedback ? (
        <p
          ref={feedbackRef}
          className={`block-editor__markdown-import-feedback block-editor__markdown-import-feedback--${feedback.type}`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      ) : null}
      <ConfirmDialog
        cancelText={text.markdownImport.cancel}
        confirmText={text.markdownImport.confirm}
        description={description}
        open={Boolean(pendingImport) && !disabled}
        title={text.markdownImport.dialogTitle}
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          if (pendingImport && !disabledRef.current) applyImport(pendingImport)
        }}
      />
    </div>
  )
}
