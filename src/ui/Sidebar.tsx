import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useStudio } from '../state/StudioContext'
import { groupGarments } from '../garments/registry'
import { ArtworkUpload } from './ArtworkUpload'
import type { ArtworkSide, ArtworkSlotState } from '../types'

export function Sidebar() {
  const {
    garments,
    garment,
    garmentId,
    selectGarment,
    front,
    back,
    template,
    uploadArtwork,
    uploadTemplate,
    removeArtwork,
    removeTemplate,
    fabricColor,
    hexDraft,
    setHexDraft,
    commitHex,
    setFabricColor,
    detectColorFromArtwork,
    setAutoColor,
    autoColor,
    panels,
    panelsOpen,
    setPanelsOpen,
    uploadPanel,
    removePanel,
    updateAdjustments,
    resetAdjustments,
    fitArtwork,
    restoreArtwork,
    setZipperVisible,
    zipperVisible,
    cameraPreset,
  } = useStudio()

  const grouped = groupGarments(garments)
  const current = garments.find((g) => g.id === garmentId)
  const [frontAdjustOpen, setFrontAdjustOpen] = useState(true)
  const [backAdjustOpen, setBackAdjustOpen] = useState(true)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  useEffect(() => {
    if (back.prepared) setBackAdjustOpen(true)
  }, [back.prepared])

  useEffect(() => {
    if ((cameraPreset === 'back' || cameraPreset === 'back-quarter') && back.prepared) {
      setBackAdjustOpen(true)
    }
    if ((cameraPreset === 'front' || cameraPreset === 'front-quarter') && front.prepared) {
      setFrontAdjustOpen(true)
    }
  }, [cameraPreset, back.prepared, front.prepared])

  return (
    <aside className="sidebar" aria-label="Design controls">
      <section className="panel-section">
        <h2 className="section-title">Garment</h2>
        <div className="garment-select-row">
          {current ? <img src={current.thumbnailUrl} alt="" className="garment-thumb-sm" /> : null}
          <select
            id="garment-select"
            value={garmentId ?? ''}
            onChange={(e) => void selectGarment(e.target.value)}
            aria-label="Garment selection"
          >
            {grouped.map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </section>

      <section className="panel-section">
        <h2 className="section-title">Artwork</h2>
        <ArtworkUpload
          side="front"
          label="Front"
          slot={front}
          adjustOpen={frontAdjustOpen}
          onUpload={(file) => uploadArtwork('front', file)}
          onRemove={() => removeArtwork('front')}
          onToggleAdjust={() => setFrontAdjustOpen((open) => !open)}
        />
        {frontAdjustOpen && front.prepared ? (
          <AdjustmentCard
            side="front"
            label="Front placement"
            adj={front.adjustments}
            updateAdjustments={updateAdjustments}
            resetAdjustments={resetAdjustments}
            fitArtwork={fitArtwork}
            restoreArtwork={restoreArtwork}
            advancedOpen={advancedOpen}
            setAdvancedOpen={setAdvancedOpen}
          />
        ) : null}
        <ArtworkUpload
          side="back"
          label="Back"
          slot={back}
          adjustOpen={backAdjustOpen}
          onUpload={(file) => uploadArtwork('back', file)}
          onRemove={() => removeArtwork('back')}
          onToggleAdjust={() => setBackAdjustOpen((open) => !open)}
        />
        {backAdjustOpen && back.prepared ? (
          <AdjustmentCard
            side="back"
            label="Back placement"
            adj={back.adjustments}
            updateAdjustments={updateAdjustments}
            resetAdjustments={resetAdjustments}
            fitArtwork={fitArtwork}
            restoreArtwork={restoreArtwork}
            advancedOpen={advancedOpen}
            setAdvancedOpen={setAdvancedOpen}
          />
        ) : null}
        {garment?.templateMapping?.enabled ? (
          <ArtworkUpload
            side="front"
            label="Full template"
            slot={template}
            adjustOpen={false}
            onUpload={(file) => uploadTemplate(file)}
            onRemove={() => removeTemplate()}
            onToggleAdjust={() => undefined}
            showAdjust={false}
          />
        ) : null}
        <button type="button" className="text-btn block" onClick={() => setPanelsOpen(!panelsOpen)}>
          {panelsOpen ? 'Hide panel artwork' : 'Add panel artwork'}
        </button>
        {panelsOpen && panels.length > 0 ? (
          <div className="panel-uploads">
            {panels.map((panel) => {
              const region = garment?.regions.find((r) => r.id === panel.regionId)
              return (
                <PanelUploadRow
                  key={panel.regionId}
                  label={region?.label ?? panel.regionId}
                  panel={panel}
                  onUpload={(file) => void uploadPanel(panel.regionId, file)}
                  onRemove={() => removePanel(panel.regionId)}
                />
              )
            })}
          </div>
        ) : null}
      </section>

      <section className="panel-section">
        <h2 className="section-title">Fabric</h2>
        <ColorRow
          fabricColor={fabricColor}
          hexDraft={hexDraft}
          setHexDraft={setHexDraft}
          commitHex={commitHex}
          setFabricColor={setFabricColor}
        />
        <label className="checkbox-row">
          <input type="checkbox" checked={autoColor} onChange={(e) => setAutoColor(e.target.checked)} />
          Automatic color from artwork
        </label>
        <button type="button" className="text-btn block" onClick={detectColorFromArtwork}>
          Detect from artwork
        </button>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={!zipperVisible}
            onChange={(e) => setZipperVisible(!e.target.checked)}
          />
          Hide 3D zipper when artwork includes zipper
        </label>
      </section>
    </aside>
  )
}

function ColorRow({
  fabricColor,
  hexDraft,
  setHexDraft,
  commitHex,
  setFabricColor,
}: {
  fabricColor: string
  hexDraft: string
  setHexDraft: (v: string) => void
  commitHex: () => void
  setFabricColor: (v: string) => void
}) {
  const pickerId = useId()
  return (
    <div className="color-row">
      <label htmlFor={pickerId} className="sr-only">
        Base fabric color
      </label>
      <input
        id={pickerId}
        type="color"
        value={fabricColor}
        onChange={(e) => setFabricColor(e.target.value)}
        aria-label="Base fabric color"
      />
      <input
        type="text"
        className="hex-input"
        value={hexDraft}
        onChange={(e) => setHexDraft(e.target.value)}
        onBlur={commitHex}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitHex()
        }}
        aria-label="Fabric color HEX"
        spellCheck={false}
      />
    </div>
  )
}

function PanelUploadRow({
  label,
  panel,
  onUpload,
  onRemove,
}: {
  label: string
  panel: { thumbnailUrl: string | null; error: string | null }
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <PanelUploadInner
      label={label}
      panel={panel}
      inputRef={inputRef}
      onUpload={onUpload}
      onRemove={onRemove}
    />
  )
}

function PanelUploadInner({
  label,
  panel,
  inputRef,
  onUpload,
  onRemove,
}: {
  label: string
  panel: { thumbnailUrl: string | null; error: string | null }
  inputRef: RefObject<HTMLInputElement | null>
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  return (
    <div className="panel-row">
      <span className="panel-label">{label}</span>
      {panel.thumbnailUrl ? <img src={panel.thumbnailUrl} alt="" className="panel-thumb" /> : null}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onUpload(file)
        }}
      />
      <div className="upload-actions">
        <button type="button" className="text-btn" onClick={() => inputRef.current?.click()}>
          {panel.thumbnailUrl ? 'Replace' : 'Upload'}
        </button>
        {panel.thumbnailUrl ? (
          <button type="button" className="text-btn danger" onClick={onRemove}>
            Remove
          </button>
        ) : null}
      </div>
      {panel.error ? <p className="field-error">{panel.error}</p> : null}
    </div>
  )
}

function AdjustmentCard({
  side,
  label,
  adj,
  updateAdjustments,
  resetAdjustments,
  fitArtwork,
  restoreArtwork,
  advancedOpen,
  setAdvancedOpen,
}: {
  side: ArtworkSide
  label: string
  adj: ArtworkSlotState['adjustments']
  updateAdjustments: (side: ArtworkSide, patch: Partial<ArtworkSlotState['adjustments']>) => void
  resetAdjustments: (side: ArtworkSide) => void
  fitArtwork: (side: ArtworkSide) => void
  restoreArtwork: (side: ArtworkSide) => Promise<void>
  advancedOpen: boolean
  setAdvancedOpen: (open: boolean | ((current: boolean) => boolean)) => void
}) {
  return (
    <div className="adjustment-group">
      <h3 className="adjustment-title">{label}</h3>
      <RangeField
        id={`${side}-offset-x`}
        label="Horizontal"
        value={adj.offsetX}
        min={-0.35}
        max={0.35}
        step={0.005}
        onChange={(v) => updateAdjustments(side, { offsetX: v })}
      />
      <RangeField
        id={`${side}-offset-y`}
        label="Vertical"
        value={adj.offsetY}
        min={-0.35}
        max={0.35}
        step={0.005}
        onChange={(v) => updateAdjustments(side, { offsetY: v })}
      />
      <RangeField
        id={`${side}-scale`}
        label="Scale"
        value={adj.scale}
        min={0.85}
        max={1.15}
        step={0.005}
        onChange={(v) => updateAdjustments(side, { scale: v })}
      />
      <div className="upload-actions">
        <button type="button" className="text-btn" onClick={() => fitArtwork(side)}>
          Fit to garment
        </button>
        <button type="button" className="text-btn" onClick={() => resetAdjustments(side)}>
          Reset
        </button>
        <button type="button" className="text-btn" onClick={() => setAdvancedOpen((open) => !open)}>
          {advancedOpen ? 'Hide advanced' : 'Advanced'}
        </button>
      </div>
      {advancedOpen ? (
        <div className="advanced-adjust">
          <RangeField
            id={`${side}-rotation`}
            label="Rotation (°)"
            value={adj.rotation}
            min={-25}
            max={25}
            step={0.5}
            onChange={(v) => updateAdjustments(side, { rotation: v })}
          />
          <RangeField
            id={`${side}-tolerance`}
            label="Background removal"
            value={adj.backgroundTolerance}
            min={4}
            max={80}
            step={1}
            onChange={(v) => updateAdjustments(side, { backgroundTolerance: v })}
          />
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={adj.backgroundRemoval}
              onChange={(e) => updateAdjustments(side, { backgroundRemoval: e.target.checked })}
            />
            Remove background automatically
          </label>
          <button type="button" className="text-btn" onClick={() => void restoreArtwork(side)}>
            Restore original
          </button>
        </div>
      ) : null}
    </div>
  )
}

function RangeField({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
}) {
  return (
    <label className="slider-row" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}