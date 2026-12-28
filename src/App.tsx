import { StudioProvider, useStudio } from './state/StudioContext'
import { Sidebar } from './ui/Sidebar'
import { Toolbar } from './ui/Toolbar'
import { Viewport } from './ui/Viewport'

function Workspace() {
  const studio = useStudio()
  return (
    <div className={`app${studio.sidebarOpen ? '' : ' sidebar-collapsed'}`}>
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
