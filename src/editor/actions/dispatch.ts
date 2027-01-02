import { actionDefinitionById } from './definitions'
import type {
  ActionContext,
  ActionDefinition,
  ActionId,
  ActionObserver,
} from './types'

export const createActionDispatcher = (observer?: ActionObserver) => {
  const isAvailable = (actionId: ActionId, context: ActionContext) => {
    if (context.readOnly || context.disabled) return false
    const definition = actionDefinitionById.get(actionId)
    return Boolean(definition?.isAvailable(context))
  }

  const dispatch = (
    actionId: ActionId,
    context: ActionContext,
  ): boolean | Promise<boolean> => {
    if (!isAvailable(actionId, context)) return false
    const definition = actionDefinitionById.get(actionId)
    if (!definition) return false
    let result: void | boolean | Promise<boolean>
    try {
      result = definition.run(context)
    } catch {
      return false
    }
    const notify = () => observer?.record(actionId, Date.now())
    if (result && typeof (result as Promise<boolean>).then === 'function') {
      return Promise.resolve(result as Promise<boolean>).then(
        (ok) => {
          if (ok) notify()
          return Boolean(ok)
        },
        () => false,
      )
    }
    if (result === false) return false
    notify()
    return true
  }

  const getDefinition = (actionId: ActionId): ActionDefinition | undefined =>
    actionDefinitionById.get(actionId)

  return { dispatch, isAvailable, getDefinition }
}

export type ActionDispatcher = ReturnType<typeof createActionDispatcher>
