import { z, type ZodType } from 'zod'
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
  /** A made-up value to try a page with. Null where there is nothing to pick from. */
  sample(settings: Settings, n: number): Value | null
  /** Only for types that say how far along an item is. The highest rank on a board colors its squares. */
  progress?: {
    rank: number
    /** False when this column's settings say nothing about progress. */
    applies?(settings: Settings): boolean
    of(value: Value | null, settings: Settings): Progress
    /** The value after someone taps the item's square. */
    next(value: Value | null, settings: Settings): Value | null
  }
}

/** The choices of a tag column, shared by one choice and several. */
/** As many as theme.css and tag-colors.ts have. */
export const TAG_COLORS = 16
export const optionList = z.object({
  options: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().trim().min(1).max(60),
        color: z.int().min(0).max(TAG_COLORS - 1),
        /** How far along an item with this choice is, for stages. */
        progress: z.enum(['todo', 'doing', 'stuck', 'done']).optional(),
      }),
    )
    .max(100),
})
export type OptionList = z.infer<typeof optionList>
