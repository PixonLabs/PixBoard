import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, useCallback, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Route, Switch } from 'wouter'
import { ApiError } from './api'
import { Developer } from './app/developer'
import { Home } from './app/home'
import { NewBoard } from './app/new-board'
import { Sidebar } from './app/sidebar'
import { Settings } from './app/settings'
import { SignIn } from './app/sign-in'
import { useSync } from './app/sync'
import { useUser } from './auth'
import { watchErrors } from './debug/log'
import { BoardPage } from './features/board/board-page'
import { BuilderPage } from './features/builder/builder-page'
import { fitAndroid } from './platform/android'
import { fitDesktop } from './platform/desktop'
import { onDevice } from './platform/server'
import { MenuProvider } from './ui/menu'
import { ToastProvider, useToast } from './ui/overlays'
import { searchLongSelects } from './ui/search-select'
import './ui/theme.css'
import './ui/looks.css'

// The installed apps answer from the device, so they must not wait for a connection.
const networkMode = onDevice ? 'always' : 'online'

const client = new QueryClient({
  defaultOptions: {
    mutations: { networkMode },
    queries: {
      networkMode,
      staleTime: 30_000,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      // Coming back to the tab must not bring old data over edits that are still being saved.
      refetchOnWindowFocus: () => client.isMutating() === 0,
    },
  },
})

// Edits still on their way to the server would be lost.
addEventListener('beforeunload', (e) => client.isMutating() > 0 && e.preventDefault())

watchErrors()
fitAndroid()
fitDesktop()
searchLongSelects()

function App() {
  const { userId, isPending } = useUser()
  const toast = useToast()
  useSync(client, useCallback(() => toast({ text: 'Google needs you to sign in again.' }), [toast]))
  // Someone else's boards must never flash on screen after signing out.
  useEffect(() => {
    if (!userId) client.clear()
  }, [userId])
  if (isPending) return null
  if (!userId) return <SignIn />
  return (
    <div className="flex min-h-[var(--screen)]">
      <div className="titlebar" />
      <Sidebar />
      <div className="min-w-0 flex-1">
        <Switch>
          <Route path="/b/:id">{(p) => <BoardPage key={p.id} id={p.id} />}</Route>
          <Route path="/build/new">
            <BuilderPage />
          </Route>
          <Route path="/build/:boardId/:appId?">{(p) => <BuilderPage key={p.appId} boardId={p.boardId} appId={p.appId} />}</Route>
          <Route path="/new">
            <NewBoard />
          </Route>
          <Route path="/settings/:page?">{(p) => <Settings key={p.page} page={p.page} />}</Route>
          <Route path="/developer">
            <Developer />
          </Route>
          <Route>
            <Home />
          </Route>
        </Switch>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MenuProvider>
          <App />
        </MenuProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
