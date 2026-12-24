import type { ImageDraft } from '@/images/types'
import type { ImageCropState } from '@/images/crop/cropState'
import type { HistoryCommitOptions } from '@/model/history'
import type { ImageBlock } from '@/model/types'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'
import type { ValidateFile } from '../types'
import type { ImagePlacementTarget } from './imagePlacement'

export const IMAGE_FILE_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif'

export type ImageOperationAnchor = {
  blockId?: string
  x?: number
  y?: number
}

export type ImageOperationFeedback = {
  kind: 'processing' | 'error'
  message: string
  anchor?: ImageOperationAnchor
}

export type InlineCropSession = {
  blockId: string
  blockUrl: string
  sourceFile: File
  sourceUrl: string
  state: ImageCropState
  initial: ImageCropState
  naturalSize: { width: number; height: number } | null
  remoteOnly: boolean
  modalOpen: boolean
  applying: boolean
  error: string | null
}

export type LegacyCropSession = {
  id: number
  mode: 'insert' | 'replace' | 'recrop'
  file: File
  sourceUrl: string
  placementTarget?: ImagePlacementTarget
  history?: HistoryCommitOptions
  blockId?: string
  expectedUrl?: string
  origin?: BlockFocusSnapshot | null
  onResult?: (success: boolean) => void
  state: ImageCropState
  initial: ImageCropState | null
  naturalSize: { width: number; height: number } | null
  applying: boolean
  error: string | null
}

export type LegacyGifSession = {
  id: number
  mode: 'insert' | 'replace'
  file: File
  previewUrl: string
  placementTarget?: ImagePlacementTarget
  history?: HistoryCommitOptions
  blockId?: string
  expectedUrl?: string
  origin?: BlockFocusSnapshot | null
  onResult?: (success: boolean) => void
}

export type PickerAction =
  | {
      kind: 'insert'
      placementTarget: ImagePlacementTarget
      origin: BlockFocusSnapshot | null
      history?: HistoryCommitOptions
      onResult?: (success: boolean) => void
    }
  | {
      kind: 'replace'
      blockId: string
      expectedUrl: string
      onResult?: (success: boolean) => void
    }

export type RememberedCrop = {
  state: ImageCropState
  naturalSize: { width: number; height: number } | null
}

type MutableBox<T> = { current: T }

type StateSetter<T> = (value: T | ((current: T) => T)) => void

export type ImageUploadContext = {
  model: BlockEditorModel
  fileInputRef: MutableBox<HTMLInputElement | null>
  inlineCropRef: MutableBox<InlineCropSession | null>
  legacyCropRef: MutableBox<LegacyCropSession | null>
  legacyGifRef: MutableBox<LegacyGifSession | null>
  feedbackRef: MutableBox<ImageOperationFeedback | null>
  feedbackTimerRef: MutableBox<number | null>
  disabledRef: MutableBox<boolean>
  readOnlyRef: MutableBox<boolean>
  legacyFlowRef: MutableBox<boolean>
  validateFileRef: MutableBox<ValidateFile | undefined>
  trackDraftUrlRef: MutableBox<((previewUrl: string) => void) | undefined>
  imageDraftsRef: MutableBox<ReadonlyMap<string, ImageDraft>>
  knownDraftsRef: MutableBox<Map<string, ImageDraft>>
  cropMemoryRef: MutableBox<Map<string, RememberedCrop>>
  pickerActionRef: MutableBox<PickerAction | null>
  pickerResolvedRef: MutableBox<boolean>
  operationRef: MutableBox<number>
  sessionIdRef: MutableBox<number>
  mountedRef: MutableBox<boolean>
  setErrorState: StateSetter<string | null>
  setFeedbackState: StateSetter<ImageOperationFeedback | null>
  setPreparingCrop: StateSetter<boolean>
  setInlineCropState: StateSetter<InlineCropSession | null>
  setLegacyCropModalState: StateSetter<LegacyCropSession | null>
  setLegacyGifModalState: StateSetter<LegacyGifSession | null>
  commitInlineCrop: (next: InlineCropSession | null) => InlineCropSession | null
  updateInlineCrop: (
    blockId: string,
    updater: (current: InlineCropSession) => InlineCropSession,
  ) => void
  commitLegacyCrop: (next: LegacyCropSession | null) => LegacyCropSession | null
  updateLegacyCrop: (
    updater: (current: LegacyCropSession) => LegacyCropSession,
  ) => void
  commitLegacyGif: (next: LegacyGifSession | null) => LegacyGifSession | null
  clearFeedbackTimer: () => void
  clearFeedback: () => void
  beginOperation: () => number
  showFeedback: (next: ImageOperationFeedback, timeout?: boolean) => void
  restoreOrigin: (origin?: BlockFocusSnapshot | null) => void
  getDraft: (url: string) => ImageDraft | undefined
  isGifBlock: (block: ImageBlock) => boolean
  forgetDraft: (previewUrl: string) => void
  notifyDraft: (draft: ImageDraft) => void
}

export type ImageUploadRuntime = {
  handlePickedFiles: (
    files: File[],
    action: PickerAction,
    token: number,
    revision: number,
  ) => Promise<void>
  pasteImageFiles: (
    files: File[],
    target: ImagePlacementTarget,
    anchor: ImageOperationAnchor | undefined,
    token: number,
    revision: number,
  ) => void
  dropImageFiles: (
    files: File[],
    target: ImagePlacementTarget,
    anchor: ImageOperationAnchor | undefined,
    token: number,
    revision: number,
  ) => void
  startCrop: (block: ImageBlock, token: number, revision: number) => void
  applyInlineCrop: (blockId: string) => Promise<void>
  applyLegacyCrop: () => Promise<void>
  cancelInlineCrop: (blockId?: string) => void
  resetInlineCrop: (blockId: string) => void
  openInlineCropModal: (blockId: string) => void
  closeInlineCropModal: (blockId: string) => void
  updateInlineCropState: (blockId: string, state: ImageCropState) => void
  updateInlineCropRect: (
    blockId: string,
    rect: ImageCropState['rect'],
  ) => void
  reportInlineCropNaturalSize: (
    blockId: string,
    size: { width: number; height: number },
  ) => void
  closeLegacyCropModal: () => void
  confirmLegacyGif: () => void
  cancelLegacyGif: () => void
  updateLegacyCropState: (state: ImageCropState) => void
  reportLegacyCropNaturalSize: (size: {
    width: number
    height: number
  }) => void
}

export const revokeSourceUrl = (url: string | null | undefined) => {
  if (url) URL.revokeObjectURL(url)
}
