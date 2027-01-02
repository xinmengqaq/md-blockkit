export const assertNever = (value: never): never => {
  throw new Error(`unhandled block type: ${JSON.stringify(value)}`)
}
