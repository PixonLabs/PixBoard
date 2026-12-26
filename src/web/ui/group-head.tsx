import type { Group, Progress } from '../../shared/types'
import { EditableText } from './fields'
import type { MenuAction } from './menu'

/** What you can do with a group. Only an empty one can go, and a board keeps at least one. */
export const groupMenu = (group: Group, empty: boolean, last: boolean, actions: Props['actions']): MenuAction[] => [
  { label: 'Rename', rename: { value: group.name, save: (name) => actions.renameGroup(group.id, name) } },
  ...(last ? [] : [{ label: empty ? 'Delete group' : 'Delete group (empty it first)', disabled: !empty, run: () => actions.removeGroup(group.id) }]),
]

interface Props {
  group: Group
  states: Progress[]
  canRemove: boolean
  actions: { renameGroup(id: string, name: string): void; removeGroup(id: string): void }
}

/** A group's name, edited in place, and how much of it is done. */
export function GroupHead({ group, states, canRemove, actions }: Props) {
  return (
    <div className="flex items-center gap-3">
      <h2 className="min-w-0">
        <EditableText
          data-menu
          aria-label="Group name"
          maxLength={200}
          value={group.name}
          onSave={(t) => t.trim() && actions.renameGroup(group.id, t.trim())}
          className="field-sizing-content h-9 max-w-full min-w-16 text-[19px] font-semibold max-md:text-[17px]"
        />
      </h2>
      {states.length > 0 && (
        <span className="flex-none text-soft">
          {states.filter((s) => s === 'done').length} of {states.length}
        </span>
      )}
      {canRemove && (
        <button type="button" onClick={() => actions.removeGroup(group.id)} className="h-9 flex-none text-sm text-soft underline">
          Remove group
        </button>
      )}
    </div>
  )
}
