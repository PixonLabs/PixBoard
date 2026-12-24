import { checklist } from './checklist'
import type { View } from './contract'
import { kanban } from './kanban'
import { table } from './table'

/** Every view. Add one folder and one line here. */
export const views: View[] = [table, kanban, checklist]
