import { useRef, useState } from 'react'
import type { RefObject } from 'react'

import { useGSAP } from '@gsap/react'

import { gsap } from './gsap'
import { useReducedMotion } from './preferences'
import {
  dialogMotion,
  getMotionPreset,
  type MotionOrigin,
  type MotionVariant,
} from './presets'

// 只清理动画自己写入的属性，保留元素上由 React 控制的布局内联样式。
const MOTION_CLEAR_PROPS = 'opacity,visibility,transform,transformOrigin'

type UseEnterMotionOptions = {
  active?: boolean
  origin?: MotionOrigin
}

export const useEnterMotion = <T extends HTMLElement>(
  variant: MotionVariant,
  { active = true, origin = 'center' }: UseEnterMotionOptions = {},
) => {
  const ref = useRef<T>(null)
  const reducedMotion = useReducedMotion()
  const reducedMotionRef = useRef(reducedMotion)
  reducedMotionRef.current = reducedMotion

  useGSAP(
    () => {
      const element = ref.current
      if (!active || !element || reducedMotionRef.current) return
      const preset = getMotionPreset(variant, origin)
      gsap.fromTo(element, preset.from, {
        ...preset.to,
        overwrite: 'auto',
        clearProps: MOTION_CLEAR_PROPS,
      })
    },
    {
      dependencies: [active, variant, origin],
      revertOnUpdate: true,
    },
  )

  return ref
}

type UsePresenceMotionOptions = {
  open: boolean
  variant: MotionVariant
  origin?: MotionOrigin
  onExited?: () => void
}

export const usePresenceMotion = <T extends HTMLElement>({
  open,
  variant,
  origin = 'center',
  onExited,
}: UsePresenceMotionOptions) => {
  const ref = useRef<T>(null)
  const reducedMotion = useReducedMotion()
  const [rendered, setRendered] = useState(open)
  const onExitedRef = useRef(onExited)
  onExitedRef.current = onExited

  // 再次打开时在提交前恢复挂载，避免先出现一帧空白
  if (open && !rendered) setRendered(true)

  useGSAP(
    () => {
      const element = ref.current
      if (!open || !rendered || !element || reducedMotion) return
      const preset = getMotionPreset(variant, origin)
      gsap.fromTo(element, preset.from, {
        ...preset.to,
        overwrite: 'auto',
        clearProps: MOTION_CLEAR_PROPS,
      })
    },
    {
      dependencies: [open, rendered, reducedMotion, variant, origin],
      revertOnUpdate: true,
    },
  )

  useGSAP(
    () => {
      if (open || !rendered) return
      const element = ref.current
      const finish = () => {
        setRendered(false)
        onExitedRef.current?.()
      }
      if (reducedMotion || !element) {
        finish()
        return
      }
      const preset = getMotionPreset(variant, origin)
      const timeline = gsap.timeline({ onComplete: finish })
      timeline.to(element, { ...preset.exit, overwrite: 'auto' })
    },
    {
      dependencies: [open, rendered, reducedMotion, variant, origin],
      revertOnUpdate: true,
    },
  )

  return { ref, rendered }
}

type UseDialogMotionOptions = {
  open: boolean
  backdropRef: RefObject<HTMLElement | null>
  panelRef: RefObject<HTMLElement | null>
  onExited?: () => void
}

export const useDialogMotion = ({
  open,
  backdropRef,
  panelRef,
  onExited,
}: UseDialogMotionOptions) => {
  const reducedMotion = useReducedMotion()
  const [rendered, setRendered] = useState(open)
  const onExitedRef = useRef(onExited)
  onExitedRef.current = onExited

  // 再次打开时在提交前恢复挂载，避免先出现一帧空白
  if (open && !rendered) setRendered(true)

  useGSAP(
    () => {
      const backdrop = backdropRef.current
      const panel = panelRef.current
      if (!open || !rendered || !backdrop || !panel || reducedMotion) return
      const timeline = gsap.timeline({ defaults: { overwrite: 'auto' } })
      timeline.fromTo(
        backdrop,
        dialogMotion.backdrop.from,
        { ...dialogMotion.backdrop.to, clearProps: MOTION_CLEAR_PROPS },
        0,
      )
      timeline.fromTo(
        panel,
        dialogMotion.panel.from,
        { ...dialogMotion.panel.to, clearProps: MOTION_CLEAR_PROPS },
        0,
      )
    },
    {
      dependencies: [open, rendered, reducedMotion],
      revertOnUpdate: true,
    },
  )

  useGSAP(
    () => {
      if (open || !rendered) return
      const backdrop = backdropRef.current
      const panel = panelRef.current
      const finish = () => {
        setRendered(false)
        onExitedRef.current?.()
      }
      if (reducedMotion || !backdrop || !panel) {
        finish()
        return
      }
      const timeline = gsap.timeline({
        defaults: { overwrite: 'auto' },
        onComplete: finish,
      })
      timeline.to(panel, dialogMotion.panel.exit, 0)
      timeline.to(backdrop, dialogMotion.backdrop.exit, 0)
    },
    {
      dependencies: [open, rendered, reducedMotion],
      revertOnUpdate: true,
    },
  )

  return { rendered }
}
