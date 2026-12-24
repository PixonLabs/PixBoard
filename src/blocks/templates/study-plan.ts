import type { Template } from './contract'

export const studyPlan: Template = {
  id: 'study-plan',
  name: 'Study plan',
  hint: 'Status, due date and subject',
  boardName: 'Study plan',
  view: 'table',
  groups: ['This week', 'Next week', 'Later'],
  columns: [
    { type: 'status', name: 'Status' },
    { type: 'date', name: 'Due' },
    { type: 'tag', name: 'Subject' },
    { type: 'number', name: 'Time', settings: { prefix: '', suffix: 'min' } },
  ],
  picture: ['t w d ', 't w d ', 't s d ', 't   d '],
}
