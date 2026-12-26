// What a custom screen's code can say to PixBoard, and the small script that gives it the words. The frame is never trusted.
import { z } from 'zod'
import { family } from '../columns/family'
import { cleanValue } from '../columns/registry'
import type { BoardData } from '../../shared/types'
import type { BoardActions } from '../views/contract'

const id = z.string().max(64)
const name = z.string().trim().min(1).max(200)
const values = z.record(id, z.unknown())

export const fromFrame = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('ready') }),
  z.strictObject({ do: z.literal('pong') }),
  z.strictObject({ do: z.literal('add'), name, values: values.optional() }),
  z.strictObject({ do: z.literal('set'), item: id, column: id, value: z.unknown() }),
  z.strictObject({ do: z.literal('rename'), item: id, name }),
  z.strictObject({ do: z.literal('trash'), items: z.array(id).min(1).max(1000) }),
  z.strictObject({ do: z.literal('open'), item: id }),
])
export type FromFrame = z.infer<typeof fromFrame>

/** More than this in one second is dropped. A pong is not counted. */
export const PER_SECOND = 20

export function limiter(now: () => number = Date.now) {
  let from = 0
  let count = 0
  return () => {
    if (now() - from >= 1000) [from, count] = [now(), 0]
    return ++count <= PER_SECOND
  }
}

/** Does one message. `ask` is for moving several items to the trash at once: it gets how many. */
export function obey(message: FromFrame, data: BoardData, actions: BoardActions, on: { open(itemId: string): void; ask(count: number, yes: () => void): void }) {
  const item = (itemId: string) => data.items.find((i) => i.id === itemId)
  const column = (columnId: string) => data.columns.find((c) => c.id === columnId)
  switch (message.do) {
    case 'add': {
      const group = data.groups[0]
      if (!group) return
      const clean: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(message.values ?? {})) {
        const found = column(key)
        const ok = found && cleanValue(found, value)
        if (ok !== undefined) clean[key] = ok
      }
      actions.addItem(group.id, message.name, clean)
      return
    }
    case 'set': {
      const found = column(message.column)
      if (!found || !item(message.item)) return
      // null empties the cell.
      const ok = message.value === null ? null : cleanValue(found, message.value)
      if (ok !== undefined) actions.setValue(message.item, found.id, ok)
      return
    }
    case 'rename':
      if (item(message.item)) actions.renameItem(message.item, message.name)
      return
    case 'trash': {
      const found = [...new Set(message.items)].flatMap((i) => item(i) ?? [])
      // What is inside goes too, so it counts.
      const inside = family(data.columns, data.items)
      const all = [...new Set(found.flatMap((i) => [i, ...(inside?.inside(i) ?? [])]))]
      if (all.length === 1) actions.removeItem(all[0]!)
      else if (all.length > 1) on.ask(all.length, () => actions.removeItems(all))
      return
    }
    case 'open':
      if (item(message.item)) on.open(message.item)
  }
}

// Runs inside the frame, before the code the AI wrote.
const PRELUDE = `<script>(()=>{let data,tell;const say=(m)=>parent.postMessage(m,'*');
window.pixboard={onData(f){tell=f;if(data)f(data)},add:(name,values)=>say({do:'add',name,values}),set:(item,column,value)=>say({do:'set',item,column,value}),rename:(item,name)=>say({do:'rename',item,name}),trash:(items)=>say({do:'trash',items:[].concat(items)}),open:(item)=>say({do:'open',item})};
addEventListener('message',(e)=>{if(e.source!==parent)return;const m=e.data;if(m.type==='ping')return say({do:'pong'});if(m.type!=='data')return;data=m.data;
for(const [k,v] of Object.entries(data.colors))document.documentElement.style.setProperty('--pb-'+k,v);document.documentElement.style.colorScheme=data.dark?'dark':'light';if(tell)tell(data)});
addEventListener('DOMContentLoaded',()=>say({do:'ready'}))})()</script>`

/** The whole page the frame writes: our words first, then the AI's code. */
export const framePage = (code: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font-family:system-ui,sans-serif;background:transparent;color:var(--pb-ink)}</style>${PRELUDE}\n${code.replace(/^\s*<!doctype[^>]*>/i, '')}`
