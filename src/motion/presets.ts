import type gsap from 'gsap'

type TweenVars = NonNullable<Parameters<typeof gsap.to>[1]>

export type MotionVariant =
  'popover' | 'drawer' | 'inline' | 'indicator' | 'toast' | 'viewer'

export type MotionOrigin =
  | 'center'
  | 'top'
  | 'top-left'
  | 'top-right'
  | 'bottom'
  | 'bottom-left'
  | 'bottom-right'
  | 'left'
  | 'right'

export type MotionPreset = {
  from: TweenVars
  to: TweenVars
  exit: TweenVars
}

const transformOrigins: Record<MotionOrigin, string> = {
  center: '50% 50%',
  top: '50% 0%',
  'top-left': '0% 0%',
  'top-right': '100% 0%',
  bottom: '50% 100%',
  'bottom-left': '0% 100%',
  'bottom-right': '100% 100%',
  left: '0% 50%',
  right: '100% 50%',
}

const popoverOffsets: Record<MotionOrigin, TweenVars> = {
  center: {},
  top: { y: -4 },
  'top-left': { y: -4 },
  'top-right': { y: -4 },
  bottom: { y: 4 },
  'bottom-left': { y: 4 },
  'bottom-right': { y: 4 },
  left: { x: -4 },
  right: { x: 4 },
}

const buildPopoverPreset = (origin: MotionOrigin): MotionPreset => ({
  from: {
    // 弹层入场期间保持可聚焦：autoAlpha 会写入 visibility:hidden，导致首项 focus 失败。
    opacity: 0,
    scale: 0.97,
    ...popoverOffsets[origin],
    transformOrigin: transformOrigins[origin],
  },
  to: {
    opacity: 1,
    scale: 1,
    x: 0,
    y: 0,
    duration: 0.16,
    ease: 'power2.out',
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    duration: 0.11,
    ease: 'power1.in',
  },
})

const presets: Record<Exclude<MotionVariant, 'popover'>, MotionPreset> = {
  drawer: {
    from: {
      autoAlpha: 0,
      x: 12,
      scale: 0.985,
      transformOrigin: transformOrigins['top-right'],
    },
    to: {
      autoAlpha: 1,
      x: 0,
      scale: 1,
      duration: 0.22,
      ease: 'power2.out',
    },
    exit: { autoAlpha: 0, x: 8, duration: 0.13, ease: 'power1.in' },
  },
  inline: {
    from: { autoAlpha: 0, y: 4 },
    to: { autoAlpha: 1, y: 0, duration: 0.18, ease: 'power2.out' },
    exit: { autoAlpha: 0, y: 2, duration: 0.12, ease: 'power1.in' },
  },
  indicator: {
    from: {
      autoAlpha: 0,
      scaleX: 0.94,
      transformOrigin: transformOrigins.center,
    },
    to: { autoAlpha: 1, scaleX: 1, duration: 0.16, ease: 'power2.out' },
    exit: { autoAlpha: 0, duration: 0.12, ease: 'power1.in' },
  },
  toast: {
    from: {
      autoAlpha: 0,
      y: -12,
      scale: 0.98,
      transformOrigin: transformOrigins.top,
    },
    to: {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.22,
      ease: 'power2.out',
    },
    exit: {
      autoAlpha: 0,
      y: -8,
      scale: 0.99,
      duration: 0.16,
      ease: 'power1.in',
    },
  },
  viewer: {
    from: { autoAlpha: 0 },
    to: { autoAlpha: 1, duration: 0.2, ease: 'power2.out' },
    exit: { autoAlpha: 0, duration: 0.16, ease: 'power1.in' },
  },
}

export const getMotionPreset = (
  variant: MotionVariant,
  origin: MotionOrigin = 'center',
): MotionPreset =>
  variant === 'popover' ? buildPopoverPreset(origin) : presets[variant]

export const dialogMotion = {
  backdrop: {
    from: { autoAlpha: 0 },
    to: { autoAlpha: 1, duration: 0.22, ease: 'power2.out' },
    exit: { autoAlpha: 0, duration: 0.15, ease: 'power1.in' },
  },
  panel: {
    from: {
      autoAlpha: 0,
      y: 12,
      scale: 0.985,
      transformOrigin: transformOrigins.center,
    },
    to: {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.24,
      ease: 'power2.out',
    },
    exit: {
      autoAlpha: 0,
      y: 8,
      scale: 0.99,
      duration: 0.15,
      ease: 'power1.in',
    },
  },
} satisfies Record<string, MotionPreset>
