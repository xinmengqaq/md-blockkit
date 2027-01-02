import { createContext } from 'react'
import type { Match } from './matches'

// 仅临时揭示当前命中项；不改详情的保存状态或用户的展开偏好。
export const ActiveMatch = createContext<Match | undefined>(undefined)
