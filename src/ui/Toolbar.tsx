import { useEffect, useRef, useState } from 'react'
import { useStudio } from '../state/StudioContext'
import { DownloadIcon, FullscreenIcon, MoonIcon, SunIcon } from './icons'

export function Toolbar() {
  const { background, setBackground, exporting, exportPng, exportError, viewMode, setViewMode } = useStudio()
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const exportRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!exportMenuOpen) return
    const close = (event: PointerEvent) => {
      if (!exportRef.current?.contains(event.target as Node)) setExportMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [exportMenuOpen])

  const toggleFullscreen = async () => {
    const el = document.documentElement
    if (!document.fullscreenElement) await el.requestFullscreen()
    else await document.exitFullscreen()
  }

  const exportAndClose = (size: 2048 | 4096, transparent: boolean) => {
    setExportMenuOpen(false)
    void exportPng(size, transparent)
  }

  return (
    <header className="header">
      <div className="brand">
        <div className="mark">LNDN</div>
        <div className="brand-divider" />
        <div className="brand-name">Garment Studio</div>
      </div>
      <div className="header-actions">
        <div className="segment" role="group" aria-label="Preview background">
          <button
            type="button"
            className={background === 'light' ? 'active' : ''}
            aria-pressed={background === 'light'}
            onClick={() => setBackground('light')}
          >
            <SunIcon />
            Light
          </button>
          <button
            type="button"
            className={background === 'dark' ? 'active' : ''}
            aria-pressed={background === 'dark'}
            onClick={() => setBackground('dark')}
          >
            <MoonIcon />
            Dark
          </button>
        </div>
        <div className="segment" role="group" aria-label="Rendering mode">
          <button
            type="button"
            className={viewMode === 'studio' ? 'active' : ''}
            aria-pressed={viewMode === 'studio'}
            onClick={() => setViewMode('studio')}
          >
            Studio
          </button>
          <button
            type="button"
            className={viewMode === 'color-check' ? 'active' : ''}
            aria-pressed={viewMode === 'color-check'}
            onClick={() => setViewMode('color-check')}
          >
            Color check
          </button>
        </div>
        <button type="button" className="icon-btn" title="Fullscreen" aria-label="Fullscreen" onClick={() => void toggleFullscreen()}>
          <FullscreenIcon />
        </button>
        <div className="export-wrap" ref={exportRef}>
          <button
            type="button"
            className="primary"
            disabled={exporting}
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            onClick={() => setExportMenuOpen((open) => !open)}
          >
            <DownloadIcon />
            {exporting ? 'Exporting…' : 'Export PNG'}
          </button>
          {exportMenuOpen ? (
            <div className="export-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => exportAndClose(2048, false)}>
                2048 px — preview background
              </button>
              <button type="button" role="menuitem" onClick={() => exportAndClose(4096, false)}>
                4096 px — preview background
              </button>
              <button type="button" role="menuitem" onClick={() => exportAndClose(2048, true)}>
                2048 px — transparent
              </button>
              <button type="button" role="menuitem" onClick={() => exportAndClose(4096, true)}>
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
