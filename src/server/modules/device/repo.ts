import type { Db } from '../../platform/db'
import { user } from '../../platform/schema'

export const deviceRepo = (db: Db) => ({
  /** Boards belong to a user, so the device needs one. The first start makes it. */
  async owner(): Promise<string> {
    const id = 'device'
    await db.insert(user).values({ id, name: 'You', email: 'you@pixboard.device' }).onConflictDoNothing()
    return id
  },
})
