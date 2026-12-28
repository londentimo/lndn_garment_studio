import { useId, useRef, useState, type DragEvent } from 'react'
import { isAcceptedArtworkFile } from '../artwork/loadImage'
import type { ArtworkSide, ArtworkSlotState } from '../types'

interface ArtworkUploadProps {
  side: ArtworkSide
  label: string
  slot: ArtworkSlotState
  adjustOpen: boolean
  onUpload: (file: File) => Promise<void> | void
  onRemove: () => void
  onToggleAdjust: () => void
  showAdjust?: boolean
}

export function ArtworkUpload({
  side,
  label,
  slot,
  adjustOpen,
  onUpload,
  onRemove,
  onToggleAdjust,
  showAdjust = true,
}: ArtworkUploadProps) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const takeFile = async (file: File | undefined) => {
    if (!file) return
    if (!isAcceptedArtworkFile(file)) {
      setLocalError('Use a PNG, JPEG, WebP or SVG file.')
      return
    }
    setLocalError(null)
    await onUpload(file)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    void takeFile(event.dataTransfer.files[0])
  }

  return (
    <div className="upload-block">
      <div className="artwork-label">{label}</div>
      <div
        className={`artwork-row${dragOver ? ' drag-over' : ''}`}
        data-side={side}
        onDragEnter={(event) => {
          event.preventDefault()
          setDragOver(true)
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <button
          type="button"
          className="artwork-thumb-btn"
          aria-label={`${label} artwork upload`}
          onClick={() => inputRef.current?.click()}
        >
          {slot.thumbnailUrl ? (
            <img src={slot.thumbnailUrl} alt="" className="artwork-thumb" />
          ) : (
            <span>Upload</span>
          )}
        </button>
        <div className="upload-actions">
          <button type="button" className="text-btn" onClick={() => inputRef.current?.click()}>
            {slot.fileName ? 'Replace' : 'Browse'}
          </button>
          {slot.fileName ? (
            <button type="button" className="text-btn" onClick={onRemove}>
              Remove
            </button>
          ) : null}
          {showAdjust && slot.prepared ? (
            <button
              type="button"
              className={`text-btn${adjustOpen ? ' strong' : ''}`}
              aria-pressed={adjustOpen}
              onClick={onToggleAdjust}
            >
              Adjust
            </button>
          ) : null}
        </div>
      </div>
      <input
        id={inputId}
        ref={inputRef}
        className="sr-only"
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
        onChange={(event) => {
          void takeFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {slot.processing ? <p className="quiet">Processing</p> : null}
      {slot.error || localError ? <p className="error-text">{slot.error ?? localError}</p> : null}
    </div>
  )
}
