// The borders between blocks. See "What makes it blocky" in docs/architecture.md.
module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
    { name: 'shared-stands-alone', severity: 'error', from: { path: '^src/shared' }, to: { path: '^src/(blocks|server|web)' } },
    {
      name: 'column-types-never-import-each-other', severity: 'error',
      from: { path: '^src/blocks/columns/([^/.]+)/' },
      to: { path: '^src/blocks/(columns|views|templates)/', pathNot: ['^src/blocks/columns/$1/', '^src/blocks/columns/(ui-)?contract\\.ts$'] },
    },
    {
      name: 'views-never-import-each-other', severity: 'error',
      from: { path: '^src/blocks/views/([^/.]+)/' },
      to: { path: '^src/blocks/views/', pathNot: ['^src/blocks/views/$1/', '^src/blocks/views/contract\\.ts$'] },
    },
    {
      name: 'views-parts-and-pages-use-the-column-registry', severity: 'error',
      from: { path: '^src/blocks/(views|parts|pages)' }, to: { path: '^src/blocks/columns/[^/]+/' },
    },
    {
      name: 'blocks-use-only-the-design-system', severity: 'error',
      from: { path: '^src/blocks' }, to: { path: '^src/(server|web/(app|features|platform))' },
    },
    {
      name: 'logic-has-no-ui', severity: 'error',
      from: { path: '^src/blocks/(columns/([^/]+/logic|registry|contract)|parts/(check|data)|pages/keys)\\.ts$' }, to: { path: '\\.tsx$|^src/web|node_modules/react' },
    },
    { name: 'server-has-no-ui', severity: 'error', from: { path: '^src/server' }, to: { path: '\\.tsx$|^src/web|node_modules/react' } },
    { name: 'web-never-imports-server', severity: 'error', from: { path: '^src/web' }, to: { path: '^src/server' } },
    { name: 'design-system-stands-alone', severity: 'error', from: { path: '^src/web/ui' }, to: { path: '^src/(blocks|web/(app|features))' } },
    {
      name: 'modules-only-through-index', severity: 'error',
      from: { path: '^src/server/modules/([^/]+)/' },
      to: { path: '^src/server/modules/', pathNot: ['^src/server/modules/$1/', '^src/server/modules/[^/]+/index\\.ts$'] },
    },
    {
      name: 'app-uses-modules-through-index', severity: 'error',
      from: { path: '^src/server/[^/]+\\.ts$' }, to: { path: '^src/server/modules/[^/]+/(?!index\\.ts$)' },
    },
    {
      name: 'only-repos-touch-tables', severity: 'error',
      from: { path: '^src/server/modules', pathNot: '(repo\\.ts|modules/auth/index\\.ts)$' }, to: { path: '^src/server/platform/schema\\.ts$' },
    },
    {
      name: 'only-platform-names-the-host', severity: 'error',
      from: { path: '^src', pathNot: '^src/(server/platform/|server/main\\.|web/platform/)' },
      to: { path: 'node_modules/(postgres|@electric-sql|@hono/node-server|@capacitor)' },
    },
  ],
  options: { doNotFollow: { path: 'node_modules' }, tsPreCompilationDeps: true, tsConfig: { fileName: 'tsconfig.json' } },
}
