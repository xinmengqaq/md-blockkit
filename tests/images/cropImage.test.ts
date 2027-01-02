import { afterEach, describe, expect, it, vi } from 'vitest'

import { createCroppedImageBlob } from '@/images/crop/cropImage'

type ContextOp = {
  fills: number
  translations: unknown[][]
  rotations: number[]
  draws: unknown[][]
}

const setupCanvas = () => {
  const ops: ContextOp[] = []
  const canvases: Array<{
    width: number
    height: number
    toBlob: ReturnType<typeof vi.fn>
  }> = []
  const createElement = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((
    tagName: string,
    options?: ElementCreationOptions,
  ) => {
    if (tagName !== 'canvas') {
      return createElement(tagName, options)
    }
    const context: Record<string, unknown> = {
      translate: (...args: unknown[]) => {
        ops[ops.length - 1]?.translations.push(args)
      },
      rotate: (angle: number) => {
        ops[ops.length - 1]?.rotations.push(angle)
      },
      drawImage: (...args: unknown[]) => {
        ops[ops.length - 1]?.draws.push(args)
      },
      fillRect: () => {
        if (ops.length) ops[ops.length - 1].fills += 1
      },
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      toBlob: vi.fn((callback: (blob: Blob) => void, type: string) => {
        callback(new Blob(['encoded'], { type }))
      }),
    }
    ops.push({ fills: 0, translations: [], rotations: [], draws: [] })
    canvases.push(canvas)
    return canvas as unknown as HTMLCanvasElement
  }) as typeof document.createElement)
  return { ops, canvases }
}

const stubImage = (width = 1000, height = 500) => {
  class FakeImage {
    naturalWidth = width
    naturalHeight = height
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(_value: string) {
      queueMicrotask(() => this.onload?.())
    }
  }
  vi.stubGlobal('Image', FakeImage)
}

describe('裁剪图片编码', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('PNG 按原图分辨率输出且不填充背景，保留透明通道', async () => {
    stubImage(1000, 500)
    const { ops, canvases } = setupCanvas()

    const blob = await createCroppedImageBlob(
      'blob:source',
      { x: 100, y: 50, width: 400, height: 300 },
      0,
      'image/png',
    )

    expect(blob.type).toBe('image/png')
    expect(canvases[0]).toMatchObject({ width: 1000, height: 500 })
    expect(canvases[1]).toMatchObject({ width: 400, height: 300 })
    expect(canvases[1].toBlob).toHaveBeenCalledWith(
      expect.any(Function),
      'image/png',
      undefined,
    )
    expect(ops[0].fills).toBe(0)
    expect(ops[1].fills).toBe(0)
    expect(ops[1].draws[0]).toEqual([
      canvases[0],
      100,
      50,
      400,
      300,
      0,
      0,
      400,
      300,
    ])
  })

  it('旋转后按旋转外接尺寸绘制，WebP 与 JPEG 使用 0.92 质量', async () => {
    stubImage(1000, 500)
    setupCanvas()
    const webpBlob = await createCroppedImageBlob(
      'blob:source',
      { x: 0, y: 0, width: 200, height: 100 },
      90,
      'image/webp',
    )
    expect(webpBlob.type).toBe('image/webp')

    const setup = setupCanvas()
    const jpegBlob = await createCroppedImageBlob(
      'blob:source',
      { x: 10, y: 10, width: 200, height: 100 },
      0,
      'image/jpeg',
    )
    expect(jpegBlob.type).toBe('image/jpeg')
    expect(setup.canvases[1].toBlob).toHaveBeenCalledWith(
      expect.any(Function),
      'image/jpeg',
      0.92,
    )
  })

  it('图片加载失败时抛出错误', async () => {
    class BrokenImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.())
      }
    }
    vi.stubGlobal('Image', BrokenImage)
    setupCanvas()

    await expect(
      createCroppedImageBlob(
        'blob:broken',
        { x: 0, y: 0, width: 10, height: 10 },
        0,
        'image/png',
      ),
    ).rejects.toThrow('图片无法加载')
  })
})
