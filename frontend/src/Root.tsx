import App from './App'
import { Landing } from './pages/Landing'
import { usePath } from './lib/navigation'

export function Root() {
  const path = usePath()
  return path.startsWith('/plan') ? <App /> : <Landing />
}
