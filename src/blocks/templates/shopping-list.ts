import type { Template } from './contract'

export const shoppingList: Template = {
  id: 'shopping-list',
  name: 'Shopping list',
  hint: 'Tick things off, with quantity and store',
  boardName: 'Shopping list',
  view: 'checklist',
  groups: ['Fruit and vegetables', 'Dairy and eggs', 'Pantry'],
  columns: [
    { type: 'checkbox', name: 'Got it' },
    { type: 'number', name: 'Quantity', settings: { prefix: '×', suffix: '' } },
    {
      type: 'tag',
      name: 'Store',
      settings: {
        options: [
          { id: 'supermarket', name: 'Supermarket', color: 0 },
          { id: 'market', name: 'Market', color: 1 },
          { id: 'bakery', name: 'Bakery', color: 2 },
        ],
      },
    },
  ],
  picture: ['d tttt', 'd ttt ', 't tttt', 't tt  '],
}
