import { useCallback, useEffect, useRef, useState } from 'react'

import type { ImageDraft } from '@/images/types'
import type { EditorBlock } from '@/model/types'

type ImageDraftReferencesOptions = {
  blocks: EditorBlock[]
  getHistorySnapshots: () => EditorBlock[][]
  imageDrafts: ReadonlyMap<string, ImageDraft>
  onDraftRelease?: (previewUrl: string) => void
}

const collectReferencedUrls = (
  blocks: EditorBlock[],
  historySnapshots: EditorBlock[][],
  pins: Map<string, number>,
  candidates: Set<string>,
) => {
  const urls = new Set<string>()
  const addBlocks = (list: EditorBlock[]) => {
    for (const block of list) {
      if (
        block.type === 'image' &&
        block.url &&
        candidates.has(block.url) &&
        !urls.has(block.url)
      ) {
        urls.add(block.url)
      }
      if (block.type === 'details') addBlocks(block.blocks)
    }
  }
  addBlocks(blocks)
  historySnapshots.forEach(addBlocks)
  for (const [url, count] of pins) {
    if (count > 0 && candidates.has(url)) urls.add(url)
  }
  return urls
}

export const useImageDraftReferences = ({
  blocks,
  getHistorySnapshots,
  imageDrafts,
  onDraftRelease,
}: ImageDraftReferencesOptions) => {
  const candidatesRef = useRef<Set<string>>(new Set())
  const pinsRef = useRef<Map<string, number>>(new Map())
  const referencedRef = useRef<Set<string>>(new Set())
  const releasedRef = useRef<Set<string>>(new Set())
  const mountedRef = useRef(false)
  const onReleaseRef = useRef(onDraftRelease)
  const latestRef = useRef({ blocks, getHistorySnapshots })
  const [revision, setRevision] = useState(0)

  onReleaseRef.current = onDraftRelease
  latestRef.current = { blocks, getHistorySnapshots }

  for (const key of imageDrafts.keys()) candidatesRef.current.add(key)

  useEffect(() => {
    mountedRef.current = true
    const pins = pinsRef.current
    const candidates = candidatesRef.current
    const released = releasedRef.current
    return () => {
      mountedRef.current = false
      const { blocks: latestBlocks, getHistorySnapshots: latestHistory } =
        latestRef.current
      if (!candidates.size) return
      const urls = collectReferencedUrls(
        latestBlocks,
        latestHistory(),
        pins,
        candidates,
      )
      queueMicrotask(() => {
        if (mountedRef.current) return
        for (const url of urls) {
          if (released.has(url)) continue
          released.add(url)
          onReleaseRef.current?.(url)
        }
        referencedRef.current = new Set()
      })
    }
  }, [])

  useEffect(() => {
    const candidates = candidatesRef.current
    if (!candidates.size) return
    const next = collectReferencedUrls(
      blocks,
      getHistorySnapshots(),
      pinsRef.current,
      candidates,
    )
    const previous = referencedRef.current
    for (const url of next) {
      if (!previous.has(url)) releasedRef.current.delete(url)
    }
    for (const url of previous) {
      if (!next.has(url) && !releasedRef.current.has(url)) {
        releasedRef.current.add(url)
        onReleaseRef.current?.(url)
      }
    }
    referencedRef.current = next
  }, [blocks, getHistorySnapshots, imageDrafts, revision])

  const trackUrl = useCallback((previewUrl: string) => {
    if (!previewUrl) return
    candidatesRef.current.add(previewUrl)
    setRevision((value) => value + 1)
  }, [])

  const retainUrl = useCallback((previewUrl: string) => {
    if (!previewUrl) return () => {}
    candidatesRef.current.add(previewUrl)
    pinsRef.current.set(previewUrl, (pinsRef.current.get(previewUrl) ?? 0) + 1)
    setRevision((value) => value + 1)
    let released = false
    return () => {
      if (released) return
      released = true
      const next = (pinsRef.current.get(previewUrl) ?? 0) - 1
      if (next > 0) {
        pinsRef.current.set(previewUrl, next)
      } else {
        pinsRef.current.delete(previewUrl)
      }
      setRevision((value) => value + 1)
    }
  }, [])

  return { trackUrl, retainUrl }
}

export type ImageDraftReferences = ReturnType<typeof useImageDraftReferences>
