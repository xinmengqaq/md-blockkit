import { describe, expect, it } from 'vitest'

import {
  createFullCropState,
  cropStateToPercentages,
  cropStateToPixels,
  cropStatesEqual,
  getRotatedLayout,
  getRotatedSize,
  isFullOriginalCropState,
  normalizeCropRect,
  pixelsToCropState,
  updateCropRect,
} from '@/images/crop/cropState'

describe('图片裁剪状态', () => {
  it('长图保留原始比例，不截断为 0.25–4', () => {
    const state = createFullCropState(1080, 12000)

    expect(state.aspect).toBeCloseTo(1080 / 12000)
    expect(isFullOriginalCropState(state, 1080, 12000)).toBe(true)
    const layout = getRotatedLayout(1080, 12000, 0)
    expect(layout.aspectRatio).toBeCloseTo(0.09)
    expect(layout.imageWidthPercent).toBeCloseTo(100)
    expect(layout.imageHeightPercent).toBeCloseTo(100)
  })

  it('裁剪框归一化不越界，并同步计算输出比例', () => {
    const state = createFullCropState(1000, 500)
    const next = updateCropRect(
      state,
      { x: -0.2, y: 0.8, width: 0.5, height: 0.6 },
      1000,
      500,
    )
    expect(next.rect).toEqual({
      x: 0,
      y: 0.4,
      width: 0.5,
      height: 0.6,
    })
    expect(next.aspect).toBeCloseTo((0.5 * 1000) / (0.6 * 500))
    expect(normalizeCropRect({ x: 0.9, y: 0.9, width: 0.5, height: 2 })).toEqual({
      x: 0.5,
      y: 0,
      width: 0.5,
      height: 1,
    })
  })

  it('百分比与像素互相转换保持相对位置', () => {
    const state = {
      rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.25 },
      rotation: 0,
      aspect: 2,
    }
    const pixels = cropStateToPixels(state, 1000, 500)
    expect(pixels).toEqual({ x: 100, y: 100, width: 500, height: 125 })
    const restored = pixelsToCropState(pixels, 1000, 500, 0, 2)
    expect(cropStatesEqual(restored, state)).toBe(true)
    expect(cropStateToPercentages(state)).toEqual({
      x: 10,
      y: 20,
      width: 50,
      height: 25,
    })
  })

  it('旋转后按外接矩形计算尺寸与像素裁剪区域', () => {
    const rotated = getRotatedSize(1000, 500, 90)
    expect(rotated.width).toBeCloseTo(500)
    expect(rotated.height).toBeCloseTo(1000)
    const state = { ...createFullCropState(1000, 500), rotation: 90 }
    expect(cropStateToPixels(state, 1000, 500)).toEqual({
      x: 0,
      y: 0,
      width: 500,
      height: 1000,
    })
  })
})
