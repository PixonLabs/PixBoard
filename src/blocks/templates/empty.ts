import type { Template } from './contract'

export const empty: Template = {
  id: 'empty',
  name: 'Empty board',
  hint: 'Add the columns you need',
  boardName: 'New board',
  view: 'table',
  groups: ['Items'],
  columns: [{ type: 'status', name: 'Status' }],
  picture: ['tttttt', 't    t', 't    t', 'tttttt'],
}
