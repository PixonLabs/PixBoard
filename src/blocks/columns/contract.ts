import type { ZodType } from 'zod'
import type { Progress } from '../../shared/types'

/** The rules of a column type. The server and the screens both use them. */
export interface ColumnLogic<Value = any, Settings = any> {
  id: string
  name: string
  hint: string
  settings: ZodType<Settings>
  defaultSettings: Settings
  /** What a filled cell may hold. An empty cell is `null` and is always allowed. */
  value(settings: Settings): ZodType<Value>
  compare(a: Value, b: Value, settings: Settings): number
  toText(value: Value, settings: Settings): string
  fromText(text: string, settings: Settings): Value | null
  /** Only for types that say how far along an item is. The highest rank on a board colors its squares. */
  progress?: {
    rank: number
    of(value: Value | null): Progress
    /** The value after someone taps the item's square. */
    next(value: Value | null): Value | null
  }
}
