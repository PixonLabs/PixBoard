import type { ComponentType } from 'react'
import type { Part } from '../../shared/mini-app'
import { Add, BigNumber, Button, Progress, Search, Switcher, Table, Text } from './basic'
import { Calendar } from './calendar'
import { Chart } from './chart'
import type { PartProps, Screen } from './contract'
import { partItems } from './data'
import { Filters, ShowHide } from './narrowing'
import { Html } from './html'
import { Cards, List } from './lanes'

/** Every part. Add a schema in shared/mini-app.ts and a line here to plug in a new one. */
const parts: { [T in Exclude<Part['type'], 'row'>]: ComponentType<PartProps<T>> } = {
  cards: Cards,
  list: List,
  table: Table,
  number: BigNumber,
  progress: Progress,
  text: Text,
  calendar: Calendar,
  chart: Chart,
  filters: Filters,
  'show-hide': ShowHide,
  add: Add,
  search: Search,
  switcher: Switcher,
  button: Button,
  html: Html,
}

export function ShowPart({ id, ...screen }: Screen & { id: string }) {
  const spec = screen.part(id)
  if (!spec) return null
  if (spec.type === 'row') {
    return (
      <div className="flex flex-wrap items-stretch gap-3">
        {spec.parts.map((child) => (
          <ShowPart key={child} id={child} {...screen} />
        ))}
      </div>
    )
  }
  const View = parts[spec.type] as ComponentType<PartProps<typeof spec.type>>
  return <View {...screen} spec={spec} items={partItems(spec as { only?: string; children?: boolean }, screen.data.columns, screen.data.items, screen.items)} />
}
