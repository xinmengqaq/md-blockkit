import { useGSAP } from '@gsap/react'
import rawGsap from 'gsap'

// GSAP 的 ticker、全局时间线和插件表都挂在模块级；导出值经初始化函数计算，
// 避免注册副作用被当作纯 re-export 消除，保证编辑器内部动画和对外导出的 gsap 共用同一实例。
const registerGsapPlugins = (instance: typeof rawGsap) => {
  instance.registerPlugin(useGSAP)
  return instance
}

export const gsap: typeof rawGsap = registerGsapPlugins(rawGsap)
