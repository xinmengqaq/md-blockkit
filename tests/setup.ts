import '@testing-library/jest-dom/vitest'

if (typeof URL.createObjectURL !== 'function') {
  let objectUrlId = 0
  URL.createObjectURL = () => `blob:test-object-${++objectUrlId}`
  URL.revokeObjectURL = () => {}
}

if (typeof globalThis.createImageBitmap !== 'function') {
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    writable: true,
    value: async () => ({
      width: 2,
      height: 2,
      close: () => {},
    }),
  })
}
