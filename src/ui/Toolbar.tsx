import { useState } from 'react'
import { useStudio } from '../state/StudioContext'

export function Toolbar() {
  const {
    background,
    setBackground,
    sidebarOpen,
    setSidebarOpen,
    exporting,
    exportPng,
    exportError,
    viewMode,
    setViewMode,
  } = useStudio()
  const [exportMenuOpen, setExportMenuOpen] = useState(false)

  const toggleFullscreen = async () => {
    const el = document.documentElement
    if (!document.fullscreenElement) await el.requestFullscreen()
    else await document.exitFullscreen()
  }

  return (
    <header className="toolbar">
      <div className="toolbar-start">
        <button
          type="button"
          className="icon-btn"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          <span className="icon-bars" aria-hidden />
        </button>
        <span className="app-name">LNDN Garment Studio</span>
      </div>
      <div className="toolbar-end">
        <div className="segmented" role="group" aria-label="Preview background">
          <button
            type="button"
            className={background === 'light' ? 'active' : ''}
            onClick={() => setBackground('light')}
            aria-pressed={background === 'light'}
          >
            Light
          </button>
          <button
            type="button"
            className={background === 'dark' ? 'active' : ''}
            onClick={() => setBackground('dark')}
            aria-pressed={background === 'dark'}
          >
            Dark
          </button>
        </div>
        <div className="segmented" role="group" aria-label="Lighting mode">
          <button
            type="button"
            className={viewMode === 'studio' ? 'active' : ''}
            onClick={() => setViewMode('studio')}
            aria-pressed={viewMode === 'studio'}
          >
            Studio
          </button>
          <button
            type="button"
            className={viewMode === 'color-check' ? 'active' : ''}
            onClick={() => setViewMode('color-check')}
            aria-pressed={viewMode === 'color-check'}
          >
            Color check
          </button>
        </div>
        <button type="button" className="text-btn" onClick={() => void toggleFullscreen()}>
          Fullscreen
        </button>
        <div className="export-wrap">
          <button
            type="button"
            className="primary-btn"
            disabled={exporting}
            onClick={() => setExportMenuOpen((v) => !v)}
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
          >
            {exporting ? 'Exporting…' : 'Export PNG'}
          </button>
          {exportMenuOpen ? (
            <div className="export-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => void exportPng(2048, false)}>
                2048 px — preview background
              </button>
              <button type="button" role="menuitem" onClick={() => void exportPng(4096, false)}>
                4096 px — preview background
              </button>
              <button type="button" role="menuitem" onClick={() => void exportPng(2048, true)}>
                2048 px — transparent
              </button>
              <button type="button" role="menuitem" onClick={() => void exportPng(4096, true)}>
                4096 px — transparent
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {exportError ? <p className="toolbar-error">{exportError}</p> : null}
    </header>
  )
}