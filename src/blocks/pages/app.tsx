// A mini app of either format on its board: our parts, or pages the AI wrote.
import { useState } from 'react'
import type { AnyApp, ReactApp } from '../../shared/mini-app'
import type { BoardData } from '../../shared/types'
import { converts } from '../columns/registry'
import { RatesNote } from '../columns/ui-registry'
import { MiniAppView } from '../parts/mini-app'
import { Tabs } from '../parts/tabs'
import type { BoardActions } from '../views/contract'
import { usesRates } from './functions'
import { Page } from './page'
import { locked } from './send'
import { useFunctions } from './use-functions'

interface Props {
  appKey: string
  data: BoardData
  actions: BoardActions
  onOpen(itemId: string): void
  onProblem?(text: string): void
  /** What the app's addresses answered, read by the screen around: blocks reach no network. */
  sources?: { data: Record<string, unknown>; problems: string[] }
}

export function AppView({ app, ...props }: Props & { app: AnyApp }) {
  if (app.format === 1) return <MiniAppView app={app} data={props.data} actions={props.actions} onOpen={props.onOpen} />
  return <Pages app={app} {...props} />
}

function Pages({ app, sources, ...props }: Props & { app: ReactApp }) {
  const [screenId, setScreen] = useState(app.screens[0]!.id)
  const screen = app.screens.find((s) => s.id === screenId) ?? app.screens[0]!
  // Functions run only where pages do.
  const worked = useFunctions(locked() ? app : { ...app, functions: undefined }, props.data, sources?.data)
  const converted = !props.data.columns.some(converts) && [app.functions?.code, ...app.screens.map((s) => s.code)].some(usesRates)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <Tabs screens={app.screens} current={screen.id} onPick={setScreen} />
      {!locked() ? (
        <p className="glass p-4 text-soft">This app opens in the installed PixBoard apps.</p>
      ) : !screen.code ? (
        <p className="glass p-4 text-soft">This screen is not made yet. Ask for it in the app's chat.</p>
      ) : !worked ? (
        <p className="text-soft">Opening…</p>
      ) : (
        <Page key={screen.id} {...props} code={screen.code} label={screen.about} keys={app.keys} only={screen.only} worked={{ ...worked, problems: [...(sources?.problems ?? []), ...worked.problems] }} onScreen={setScreen} />
      )}
      {/* The screen around says it for columns that convert. */}
      {converted && <RatesNote columns={[]} used />}
    </div>
  )
}
