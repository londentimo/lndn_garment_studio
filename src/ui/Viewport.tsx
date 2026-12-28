import { useEffect, useRef } from 'react'
import { GarmentViewer } from '../engine/GarmentViewer'
import { useStudio } from '../state/StudioContext'
import { CAMERA_PRESET_LABELS, type CameraPreset } from '../types'

const PRESETS: CameraPreset[] = ['front', 'front-quarter', 'side', 'back-quarter', 'back']

export function Viewport() {
  const studio = useStudio()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !studio.webglAvailable) return
    const viewer = new GarmentViewer(canvas)
    studio.setViewer(viewer)
    return () => {
      viewer.dispose()
      studio.setViewer(null)
    }
    // Viewer lifetime follows the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.webglAvailable])

  return (
    <div className={`viewport-shell bg-${studio.background}`}>
      {!studio.webglAvailable ? (
        <div className="viewport-fallback">
          <p>WebGL is required to preview garments.</p>
        </div>
      ) : (
        <canvas ref={canvasRef} className="viewport-canvas" aria-label="3D garment preview" />
      )}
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
      {studio.exporting ? <div className="viewport-status">Preparing PNG</div> : null}
      {studio.exportError ? <div className="viewport-status error">{studio.exportError}</div> : null}
      <div className="viewport-controls">
        <div className="seg" role="group" aria-label="Camera presets">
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
        </div>
        <div className="seg">
          <button type="button" onClick={() => studio.resetCamera()}>
            Reset
          </button>
          <button
            type="button"
            className={studio.autoRotate ? 'active' : ''}
            aria-pressed={studio.autoRotate}
            onClick={() => studio.setAutoRotate(!studio.autoRotate)}
          >
            Rotate
          </button>
          <button
            type="button"
            className={studio.alignmentVisible ? 'active' : ''}
            aria-pressed={studio.alignmentVisible}
            onClick={() => studio.setAlignmentVisible(!studio.alignmentVisible)}
          >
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
    </div>
  )
}
