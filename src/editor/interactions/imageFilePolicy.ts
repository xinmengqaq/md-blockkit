import { text } from '@/text'

import type {
  FileValidateAction,
  FileValidatePurpose,
  ValidateFile,
} from '../types'

export const IMAGE_FILE_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif'

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])
const IMAGE_EXTENSION = /\.(jpe?g|png|webp|gif)$/i

type FileItemLike = {
  kind?: string
  type?: string
  getAsFile?: () => File | null
}

export type FileTransferLike = {
  files?: ArrayLike<File>
  items?: ArrayLike<FileItemLike>
  types?: ArrayLike<string>
}

export const isImageFile = (file: File): boolean =>
  file.type
    ? IMAGE_MIME_TYPES.has(file.type)
    : IMAGE_EXTENSION.test(file.name)

export const getImageFileTechnicalError = (file: File): string | null => {
  if (file.size === 0) return text.image.technicalEmpty
  if (
    (file.type && !IMAGE_MIME_TYPES.has(file.type)) ||
    (!file.type && !IMAGE_EXTENSION.test(file.name))
  ) {
    return text.image.technicalType
  }
  return null
}

export const decodeImageFile = async (file: File): Promise<void> => {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    bitmap.close?.()
    return
  }
  const url = URL.createObjectURL(file)
  try {
    await new Promise<void>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('decode failed'))
      image.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export type HostValidationResult =
  | { allowed: true }
  | { allowed: false; reason: string; failed: boolean }

export const validateWithHost = async (
  validateFile: ValidateFile | undefined,
  request: {
    file: File
    purpose: FileValidatePurpose
    action: FileValidateAction
  },
  copy: { defaultReason: string; failureReason: string },
): Promise<HostValidationResult> => {
  if (!validateFile) return { allowed: true }
  try {
    const result = await validateFile(request)
    if (result === true) return { allowed: true }
    if (result === false) {
      return { allowed: false, reason: copy.defaultReason, failed: false }
    }
    if (
      result &&
      typeof result === 'object' &&
      typeof result.allowed === 'boolean'
    ) {
      if (result.allowed) return { allowed: true }
      const reason =
        typeof result.reason === 'string' && result.reason.trim().length > 0
          ? result.reason.trim()
          : copy.defaultReason
      return { allowed: false, reason, failed: false }
    }
    return { allowed: false, reason: copy.defaultReason, failed: false }
  } catch {
    return { allowed: false, reason: copy.failureReason, failed: true }
  }
}

const getImageItemFiles = (transfer: FileTransferLike): File[] => {
  const files: File[] = []
  for (const item of Array.from(transfer.items ?? [])) {
    if (item.kind !== 'file') continue
    const type = item.type ?? ''
    if (type && !type.startsWith('image/')) continue
    const file = item.getAsFile?.()
    if (file && (isImageFile(file) || type.startsWith('image/'))) {
      files.push(file)
    }
  }
  return files
}

const getTransferFiles = (transfer: FileTransferLike): File[] =>
  Array.from(transfer.files ?? []).filter(isImageFile)

export const getClipboardImageFiles = (
  clipboardData: FileTransferLike,
): File[] => {
  const fromItems = getImageItemFiles(clipboardData)
  if (fromItems.length > 0) {
    const seen = new Set<string>()
    return fromItems.filter((file) => {
      const key = `${file.name}:${file.size}:${file.lastModified}:${file.type}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  return getTransferFiles(clipboardData)
}

export const getDroppedImageFiles = (
  dataTransfer: FileTransferLike,
): File[] => {
  const files = getTransferFiles(dataTransfer)
  if (files.length > 0) return files
  return getImageItemFiles(dataTransfer)
}

export const isImageFileDrag = (dataTransfer: FileTransferLike): boolean => {
  const files = Array.from(dataTransfer.files ?? [])
  if (files.length > 0) return files.some((file) => isImageFile(file))
  const items = Array.from(dataTransfer.items ?? [])
  if (items.length > 0) {
    return items.some((item) => {
      if (item.kind !== 'file') return false
      if (item.type) return item.type.startsWith('image/')
      if (typeof item.getAsFile !== 'function') return false
      const file = item.getAsFile()
      return file ? isImageFile(file) : false
    })
  }
  return false
}

export const getImageOutputType = (file: File): string => {
  const type =
    file.type ||
    (/\.png$/i.test(file.name)
      ? 'image/png'
      : /\.webp$/i.test(file.name)
        ? 'image/webp'
        : /\.gif$/i.test(file.name)
          ? 'image/gif'
          : 'image/jpeg')
  if (type === 'image/png' || type === 'image/webp') return type
  return 'image/jpeg'
}

export const isGifFile = (file: File): boolean =>
  file.type === 'image/gif' || (!file.type && /\.gif$/i.test(file.name))

export const legacyImagePasteRejectedText = text.image.legacyPasteRejected
