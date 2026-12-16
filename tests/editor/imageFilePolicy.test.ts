import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  decodeImageFile,
  getClipboardImageFiles,
  getDroppedImageFiles,
  getImageFileTechnicalError,
  getImageOutputType,
  isGifFile,
  isImageFileDrag,
  validateWithHost,
} from '@/editor/interactions/imageFilePolicy'

const png = (name = 'a.png', type = 'image/png') =>
  new File(['x'], name, { type })

describe('图片文件策略', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('内置技术检查覆盖空文件、格式与扩展名回退', () => {
    expect(
      getImageFileTechnicalError(new File([], 'empty.png', { type: 'image/png' })),
    ).toBe('图片文件不能为空，请重新选择')
    expect(
      getImageFileTechnicalError(new File(['pdf'], 'a.pdf', { type: 'application/pdf' })),
    ).toBe('请选择 JPG、JPEG、PNG、WebP 或 GIF 格式的图片')
    expect(getImageFileTechnicalError(png())).toBeNull()
    expect(
      getImageFileTechnicalError(new File(['x'], 'photo.PNG', { type: '' })),
    ).toBeNull()
    expect(
      getImageFileTechnicalError(new File(['x'], 'photo.heic', { type: '' })),
    ).toBe('请选择 JPG、JPEG、PNG、WebP 或 GIF 格式的图片')
  })

  it('输出格式保留 PNG/WebP，其余转 JPEG；无 MIME 的 GIF 仍识别为 GIF', () => {
    expect(getImageOutputType(png())).toBe('image/png')
    expect(getImageOutputType(png('a.webp', 'image/webp'))).toBe('image/webp')
    expect(getImageOutputType(png('a.jpg', 'image/jpeg'))).toBe('image/jpeg')
    expect(getImageOutputType(png('a.png', ''))).toBe('image/png')
    expect(isGifFile(new File(['x'], 'a.gif', { type: '' }))).toBe(true)
    expect(isGifFile(png())).toBe(false)
  })

  it('剪贴板优先取图片文件并忽略 HTML 条目', () => {
    const file = png()
    const files = getClipboardImageFiles({
      items: [
        { kind: 'string', type: 'text/html' },
        { kind: 'file', type: 'image/png', getAsFile: () => file },
        { kind: 'file', type: 'image/png', getAsFile: () => file },
      ],
      files: [file],
    })
    expect(files).toEqual([file])
    const fallback = getClipboardImageFiles({
      items: [],
      files: [
        file,
        new File(['txt'], 'a.txt', { type: 'text/plain' }),
      ],
    })
    expect(fallback).toEqual([file])
  })

  it('拖入文件只接受图片，并保留顺序', () => {
    const a = png('a.png')
    const b = png('b.webp', 'image/webp')
    expect(
      getDroppedImageFiles({
        files: [a, new File(['t'], 't.txt', { type: 'text/plain' }), b],
      }),
    ).toEqual([a, b])
    expect(
      isImageFileDrag({ files: [a], items: [], types: ['Files'] }),
    ).toBe(true)
    expect(
      isImageFileDrag({
        files: [new File(['t'], 't.txt', { type: 'text/plain' })],
        items: [],
        types: ['Files'],
      }),
    ).toBe(false)
    expect(
      isImageFileDrag({
        files: [],
        items: [{ kind: 'file', type: 'image/png' }],
        types: ['Files'],
      }),
    ).toBe(true)
    expect(
      isImageFileDrag({
        files: [],
        items: [{ kind: 'file', type: 'text/plain' }],
        types: ['Files'],
      }),
    ).toBe(false)
    expect(isImageFileDrag({ files: [], items: [], types: ['Files'] })).toBe(
      false,
    )
  })

  it('解码支持 createImageBitmap 与 Image 回退', async () => {
    const close = vi.fn()
    const bitmap = vi.fn().mockResolvedValue({ close })
    vi.stubGlobal('createImageBitmap', bitmap)
    await decodeImageFile(png())
    expect(bitmap).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(1)

    vi.stubGlobal('createImageBitmap', undefined)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:decode')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    class LoadImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) {
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('Image', LoadImage)
    await decodeImageFile(png())
    expect(revoke).toHaveBeenCalledWith('blob:decode')
  })

  it('宿主校验支持布尔、带原因拒绝、默认原因与异常', async () => {
    const request = { file: png(), purpose: 'image' as const, action: 'insert' as const }
    const copy = { defaultReason: '默认拒绝', failureReason: '校验失败重试' }
    expect(await validateWithHost(undefined, request, copy)).toEqual({
      allowed: true,
    })
    expect(await validateWithHost(() => true, request, copy)).toEqual({
      allowed: true,
    })
    expect(await validateWithHost(() => false, request, copy)).toEqual({
      allowed: false,
      reason: '默认拒绝',
      failed: false,
    })
    expect(
      await validateWithHost(
        () => ({ allowed: false, reason: '  太大  ' }),
        request,
        copy,
      ),
    ).toEqual({ allowed: false, reason: '太大', failed: false })
    expect(
      await validateWithHost(
        () => ({ allowed: false }),
        request,
        copy,
      ),
    ).toEqual({ allowed: false, reason: '默认拒绝', failed: false })
    expect(
      await validateWithHost(
        () => Promise.reject(new Error('boom')),
        request,
        copy,
      ),
    ).toEqual({ allowed: false, reason: '校验失败重试', failed: true })
  })
})
