import { useOverlay } from '@/ui/overlay'
import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { usePresenceMotion } from '@/motion'
import './ui.css'

export type ToastType = 'success' | 'error'

type ToastProps = {
  message: string | null | undefined
  type: ToastType
  duration?: number
  signal?: unknown
}

const DEFAULT_DURATION: Record<ToastType, number> = {
  success: 5000,
  error: 9000,
}

export const Toast = ({ message, type, duration, signal }: ToastProps) => {
  const { portalContainer } = useOverlay()
  const [content, setContent] = useState(message ?? '')
  const [visible, setVisible] = useState(Boolean(message))
  const { ref: rootRef, rendered } = usePresenceMotion<HTMLDivElement>({
    open: visible,
    variant: 'toast',
  })

  useEffect(() => {
    if (!message) {
      setVisible(false)
      return
    }

    setContent(message)
    setVisible(true)
    const timer = window.setTimeout(
      () => setVisible(false),
      duration ?? DEFAULT_DURATION[type],
    )
    return () => window.clearTimeout(timer)
  }, [duration, message, signal, type])

  if (!rendered) return null

  const Icon = type === 'success' ? CircleCheck : CircleAlert

  return createPortal(
    <div
      aria-atomic="true"
      className={`ui-toast ui-toast--${type}`}
      ref={rootRef}
      role={type === 'error' ? 'alert' : 'status'}
    >
      <Icon aria-hidden="true" className="ui-toast__status-icon" />
      <span className="ui-toast__message">{content}</span>
      <button
        aria-label="关闭提示"
        className="ui-toast__close"
        onClick={() => setVisible(false)}
        type="button"
      >
        <X aria-hidden="true" />
      </button>
    </div>,
    portalContainer ?? document.body,
  )
}
