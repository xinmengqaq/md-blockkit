import { type ChangeEvent, useEffect, useRef, useState } from 'react'

import { releaseImageDraft } from '@/images/drafts'
import type { ImageDraft } from '@/images/types'

import type { ImageBlock, InsertionTarget } from '@/model/types'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'

const CONTENT_FILE_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif'
const CONTENT_FILE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])
const CONTENT_FILE_EXTENSION = /\.(jpe?g|png|webp|gif)$/i

type PendingImageAction =
  | { kind: 'insert'; target?: InsertionTarget }
  | { kind: 'replace'; blockId: string }

type EditorImageUploadOptions = {
  model: BlockEditorModel
  imageDrafts: ReadonlyMap<string, ImageDraft>
  disabled?: boolean
  onDraftCreate?: (draft: ImageDraft) => void
  onDraftRelease?: (previewUrl: string) => void
}

const getContentFileError = (file: File): string | null => {
  if (file.size === 0) return '图片文件不能为空，请重新选择'
  if (
    (file.type && !CONTENT_FILE_TYPES.has(file.type)) ||
    (!file.type && !CONTENT_FILE_EXTENSION.test(file.name))
  ) {
    return '请选择 JPG、JPEG、PNG、WebP 或 GIF 格式的图片'
  }
  return null
}

const readSelectedContentFile = (event: ChangeEvent<HTMLInputElement>) => {
  const file = event.target.files?.[0] ?? null
  event.target.value = ''
  return { file, error: file ? getContentFileError(file) : null }
}

const applyImageDraft = (
  action: PendingImageAction,
  draft: ImageDraft,
  model: BlockEditorModel,
): string | null | undefined => {
  if (action.kind === 'insert') {
    model.insertImageBlock(draft.previewUrl, '', action.target)
    return null
  }
  const block = model.blocksRef.current.find(
    (item): item is ImageBlock =>
      item.id === action.blockId && item.type === 'image',
  )
  if (!block) return undefined
  model.replaceBlock({ ...block, url: draft.previewUrl })
  return block.url
}

const loadStaticImageFile = async (url: string): Promise<File> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error('image unavailable')
  const blob = await response.blob()
  if (!blob.type.startsWith('image/') || blob.type === 'image/gif') {
    throw new Error('unsupported image')
  }
  return new File([blob], 'content-image', { type: blob.type })
}

const getRecropFile = (
  block: ImageBlock,
  imageDrafts: ReadonlyMap<string, ImageDraft>,
) => {
  const draft = imageDrafts.get(block.url)
  return draft?.type === 'static'
    ? Promise.resolve(draft.originalFile)
    : loadStaticImageFile(block.url)
}

const removeImageBlock = (block: ImageBlock, model: BlockEditorModel) => {
  model.deleteToolbarBlock(block.id)
}

export const useEditorImageUpload = ({
  model,
  imageDrafts,
  disabled = false,
  onDraftCreate,
}: EditorImageUploadOptions) => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingImageAction | null>(
    null,
  )
  const [removeBlock, setRemoveBlock] = useState<ImageBlock | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [preparingCrop, setPreparingCrop] = useState(false)
  const disabledRef = useRef(disabled)
  const operationRef = useRef(0)
  const mountedRef = useRef(false)
  const insertOriginRef = useRef<BlockFocusSnapshot | null>(null)
  disabledRef.current = disabled

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      operationRef.current += 1
    }
  }, [])

  const restoreInsertOrigin = () => {
    const origin = insertOriginRef.current
    insertOriginRef.current = null
    if (origin) model.restoreFocusPosition(origin)
  }

  useEffect(() => {
    if (!disabled) return
    operationRef.current += 1
    insertOriginRef.current = null
    setCropFile(null)
    setPendingAction(null)
    setRemoveBlock(null)
    setError(null)
    setPreparingCrop(false)
  }, [disabled])

  const openPicker = (action: PendingImageAction) => {
    if (disabledRef.current) return
    operationRef.current += 1
    setError(null)
    setPendingAction(action)
    fileInputRef.current?.click()
  }

  const selectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const { file, error: nextError } = readSelectedContentFile(event)
    if (!file || disabledRef.current) return
    if (nextError) {
      setError(nextError)
      setPendingAction(null)
      restoreInsertOrigin()
      return
    }
    setCropFile(file)
  }

  const cancelPicker = () => {
    if (pendingAction?.kind === 'insert') restoreInsertOrigin()
    setPendingAction(null)
  }

  const applyDraft = (draft: ImageDraft) => {
    if (disabledRef.current) {
      releaseImageDraft(draft)
      return
    }
    const action = pendingAction
    if (!action) {
      releaseImageDraft(draft)
      return
    }
    const replacedUrl = applyImageDraft(action, draft, model)
    if (replacedUrl === undefined) {
      releaseImageDraft(draft)
      return
    }
    insertOriginRef.current = null
    onDraftCreate?.(draft)
    setError(null)
  }

  const closeCrop = () => {
    setCropFile(null)
    setPendingAction(null)
    restoreInsertOrigin()
  }

  const recrop = async (block: ImageBlock) => {
    if (disabledRef.current) return
    const operation = ++operationRef.current
    setPreparingCrop(true)
    setError(null)
    try {
      const file = await getRecropFile(block, imageDrafts)
      if (
        !mountedRef.current ||
        disabledRef.current ||
        operation !== operationRef.current
      ) {
        return
      }
      setPendingAction({ kind: 'replace', blockId: block.id })
      setCropFile(file)
    } catch {
      if (
        mountedRef.current &&
        !disabledRef.current &&
        operation === operationRef.current
      ) {
        setError('当前图片无法重新裁剪，请改用更换图片')
      }
    } finally {
      if (operation === operationRef.current && mountedRef.current) {
        setPreparingCrop(false)
      }
    }
  }

  const confirmRemove = () => {
    if (disabledRef.current || !removeBlock) return
    removeImageBlock(removeBlock, model)
    setRemoveBlock(null)
  }

  return {
    accept: CONTENT_FILE_ACCEPT,
    cropFile,
    error,
    fileInputRef,
    preparingCrop,
    removeBlock,
    applyDraft,
    closeCrop,
    confirmRemove,
    openInsert: (
      target?: InsertionTarget,
      origin?: BlockFocusSnapshot | null,
    ) => {
      insertOriginRef.current =
        origin === undefined ? model.captureFocusPosition() : origin
      openPicker({ kind: 'insert', target })
    },
    openReplace: (blockId: string) => {
      insertOriginRef.current = model.captureFocusPosition()
      openPicker({ kind: 'replace', blockId })
    },
    cancelPicker,
    recrop,
    selectFile,
    setError,
    setRemoveBlock,
    getDraft: (url: string) => imageDrafts.get(url),
  }
}

export type EditorImageUpload = ReturnType<typeof useEditorImageUpload>
