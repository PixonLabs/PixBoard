import { boolean, index, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

const at = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => at('created_at').notNull().defaultNow()
const updatedAt = () => at('updated_at').notNull().defaultNow()
/** Removing only hides a row, so undo can bring it back. */
const removedAt = () => at('removed_at')

// Sign-in. Better Auth decides the shape of these four.
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})
export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: at('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index('session_user_idx').on(t.userId)],
)
export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: at('access_token_expires_at'),
    refreshTokenExpiresAt: at('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('account_user_idx').on(t.userId)],
)
export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: at('expires_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
)

// Workspaces and boards. A trigger moves updated_at forward on every change (see drizzle/), and sync keeps the newer row.
export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: createdAt(),
})
export const members = pgTable(
  'members',
  {
    workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['owner', 'editor', 'viewer'] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index('members_user_idx').on(t.userId)],
)
export const boards = pgTable(
  'boards',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    view: text('view').notNull(),
    createdAt: createdAt(),
    removedAt: removedAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('boards_workspace_idx').on(t.workspaceId)],
)

const boardId = () => text('board_id').notNull().references(() => boards.id, { onDelete: 'cascade' })

export const columns = pgTable(
  'columns',
  {
    id: text('id').primaryKey(),
    boardId: boardId(),
    type: text('type').notNull(),
    name: text('name').notNull(),
    settings: jsonb('settings').notNull(),
    position: text('position').notNull(),
    removedAt: removedAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('columns_board_idx').on(t.boardId)],
)
export const groups = pgTable(
  'groups',
  {
    id: text('id').primaryKey(),
    boardId: boardId(),
    name: text('name').notNull(),
    position: text('position').notNull(),
    removedAt: removedAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('groups_board_idx').on(t.boardId)],
)
export const items = pgTable(
  'items',
  {
    id: text('id').primaryKey(),
    boardId: boardId(),
    groupId: text('group_id').notNull().references(() => groups.id),
    name: text('name').notNull(),
    notes: text('notes').notNull().default(''),
    position: text('position').notNull(),
    values: jsonb('values').notNull().default({}),
    createdAt: createdAt(),
    removedAt: removedAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('items_board_idx').on(t.boardId), index('items_group_idx').on(t.groupId)],
)

/** A mini app's screens, as data (see shared/mini-app.ts). The items stay in the board. */
export const miniApps = pgTable(
  'mini_apps',
  {
    id: text('id').primaryKey(),
    boardId: boardId(),
    name: text('name').notNull(),
    definition: jsonb('definition').notNull(),
    createdAt: createdAt(),
    removedAt: removedAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('mini_apps_board_idx').on(t.boardId)],
)
