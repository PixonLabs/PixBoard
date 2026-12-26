import { progressOf } from '../../blocks/columns/registry'
import type { BoardSummary, Progress } from '../../shared/types'

export const statesOf = (b: BoardSummary): Progress[] => b.states.map((v) => progressOf(b.stateType, v, b.stateSettings))
