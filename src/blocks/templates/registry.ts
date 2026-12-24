import type { Template } from './contract'
import { empty } from './empty'
import { shoppingList } from './shopping-list'
import { studyPlan } from './study-plan'

/** Every template. Add one file and one line here. */
export const templates: Template[] = [shoppingList, studyPlan, empty]
