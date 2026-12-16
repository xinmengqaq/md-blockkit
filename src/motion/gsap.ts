import { useGSAP } from '@gsap/react'
import gsap from 'gsap'

// GSAP 的 ticker、全局时间线和插件表都挂在模块级；整个库只从这里接入，
// 保证编辑器内部动画和对外导出的 gsap 始终共用宿主的同一份实例。
gsap.registerPlugin(useGSAP)

export { gsap, useGSAP }
