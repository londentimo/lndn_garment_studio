import { useEffect, useRef, useState } from 'react'
import { GarmentViewer } from '../engine/GarmentViewer'
import { useStudio } from '../state/StudioContext'
import { CAMERA_PRESET_LABELS, type CameraPreset } from '../types'
import { EyeIcon, MinusIcon, MoveIcon, PlusIcon, ResetIcon, RotateIcon } from './icons'

const PRESETS: CameraPreset[] = ['front', 'front-quarter', 'side', 'back-quarter', 'back']

const VIEW_LABELS: Record<CameraPreset, string> = {
  front: 'Front',
  'front-quarter': 'Front three-quarter',
  side: 'Side',
  'back-quarter': 'Back three-quarter',
  back: 'Back',
}

export function Viewport() {
  const studio = useStudio()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const [referenceOpen, setReferenceOpen] = useState(() => !window.matchMedia('(max-width: 760px)').matches)
  const backFacing = studio.cameraPreset === 'back' || studio.cameraPreset === 'back-quarter'
  const preferred = backFacing ? studio.back : studio.front
  const reference = preferred.originalUrl ? preferred : backFacing ? studio.front : studio.back
  const referenceSide = reference === studio.back ? 'back' : 'front'

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !studio.webglAvailable) return
    const viewer = new GarmentViewer(canvas)
    studio.setViewer(viewer)
    const stop = viewer.onCameraChange(() => setZoom(viewer.getZoom()))
    return () => {
      stop()
      viewer.dispose()
      studio.setViewer(null)
    }
    // Viewer lifetime follows the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.webglAvailable])

  const changeZoom = (direction: 1 | -1) => {
    const next = studio.viewer?.adjustZoom(direction)
    if (next) setZoom(next)
  }

  return (
    <section className={`canvas bg-${studio.background}`} aria-label="Garment preview">
      {!studio.webglAvailable ? (
        <div className="viewport-fallback">
          <p>WebGL is required to preview garments.</p>
        </div>
      ) : (
        <canvas ref={canvasRef} className="viewport-canvas" aria-label="3D garment preview" />
      )}
      <div className="canvas-top">
        <div className="view-label">
          <EyeIcon />
          {VIEW_LABELS[studio.cameraPreset]}
        </div>
        <div className="zoom" aria-label="Preview zoom">
          <button type="button" aria-label="Zoom out" onClick={() => changeZoom(-1)}>
            <MinusIcon />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom in" onClick={() => changeZoom(1)}>
            <PlusIcon />
          </button>
        </div>
      </div>
      {studio.modelLoading ? <div className="viewport-status">Loading garment</div> : null}
      {studio.modelError ? (
        <div className="viewport-status error">
          <p>{studio.modelError}</p>
          {studio.garmentId ? (
            <button type="button" onClick={() => void studio.selectGarment(studio.garmentId as string)}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {studio.front.processing || studio.back.processing || studio.template.processing ? (
        <div className="viewport-status">Processing artwork</div>
      ) : null}
      {studio.atlasDebugVisible && studio.atlasPreviewUrl ? (
        <div className="atlas-debug" aria-label="Generated texture atlas">
          <div className="atlas-debug-label">Texture atlas</div>
          <img src={studio.atlasPreviewUrl} alt="Generated texture atlas" />
        </div>
      ) : null}
      {studio.viewMode === 'color-check' && reference.originalUrl ? (
        <aside className="color-reference" aria-label="Original artwork reference">
          <button
            type="button"
            aria-expanded={referenceOpen}
            title="Unlit original upload for color comparison"
            onClick={() => setReferenceOpen((open) => !open)}
          >
            Original {referenceSide}
            <span aria-hidden="true">{referenceOpen ? '−' : '+'}</span>
          </button>
          {referenceOpen ? <img src={reference.originalUrl} alt={`Original ${referenceSide} artwork`} /> : null}
        </aside>
      ) : null}
      {studio.exporting ? <div className="viewport-status">Preparing PNG</div> : null}
      {studio.exportError ? <div className="viewport-status error">{studio.exportError}</div> : null}
      <p className="hint">Drag to rotate · Scroll to zoom</p>
      <div className="canvas-bottom">
        <div className="view-toolbar" role="toolbar" aria-label="Camera views">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={studio.cameraPreset === preset ? 'active' : ''}
              aria-pressed={studio.cameraPreset === preset}
              onClick={() => studio.setCameraPreset(preset)}
            >
              {CAMERA_PRESET_LABELS[preset]}
            </button>
          ))}
          <span className="divider" aria-hidden="true" />
          <button
            type="button"
            className={`icon-btn${studio.autoRotate ? ' active' : ''}`}
            title="Auto rotate"
            aria-label="Auto rotate"
            aria-pressed={studio.autoRotate}
            onClick={() => studio.setAutoRotate(!studio.autoRotate)}
          >
            <RotateIcon />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Reset view"
            aria-label="Reset view"
            onClick={() => {
              studio.resetCamera()
              setZoom(1)
            }}
          >
            <ResetIcon />
          </button>
          <span className="divider" aria-hidden="true" />
          <button
            type="button"
            className={studio.alignmentVisible ? 'active' : ''}
            title="Alignment mode"
            aria-pressed={studio.alignmentVisible}
            onClick={() => studio.setAlignmentVisible(!studio.alignmentVisible)}
          >
            <MoveIcon />
            Align
          </button>
          <button
            type="button"
            className={studio.atlasDebugVisible ? 'active' : ''}
            aria-pressed={studio.atlasDebugVisible}
            onClick={() => studio.setAtlasDebugVisible(!studio.atlasDebugVisible)}
          >
            Atlas
          </button>
        </div>
      </div>
    </section>
  )
}
