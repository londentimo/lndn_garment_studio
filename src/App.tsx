import { StudioProvider } from './state/StudioContext'
import { Sidebar } from './ui/Sidebar'
import { Toolbar } from './ui/Toolbar'
import { Viewport } from './ui/Viewport'

function Workspace() {
  return (
    <div className="app">
      <Toolbar />
      <div className="workspace">
        <Sidebar />
        <Viewport />
      </div>
    </div>
  )
}

export default function App() {
  return (
    <StudioProvider>
      <Workspace />
    </StudioProvider>
  )
}
