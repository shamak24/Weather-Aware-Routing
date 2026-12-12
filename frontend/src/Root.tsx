import App from './App'
import { ServerStatus } from './components/ServerStatus'
import { usePath } from './lib/navigation'
import { Landing } from './pages/Landing'

export function Root() {
  const path = usePath()
  return (
    <>
      {path.startsWith('/plan') ? <App /> : <Landing />}
      <ServerStatus />
    </>
  )
}
