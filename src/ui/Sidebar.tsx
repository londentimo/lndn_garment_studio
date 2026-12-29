import { useEffect, useId, useRef, useState, type DragEvent, type RefObject } from 'react'
import { isAcceptedArtworkFile } from '../artwork/loadImage'
import { useStudio } from '../state/StudioContext'
import type { ArtworkAdjustments, ArtworkSide, ArtworkSlotState } from '../types'
import { FabricMaterials } from './FabricMaterials'
import {
  CheckIcon,
  ChevronIcon,
  FitIcon,
  MoreIcon,
  MoveIcon,
  PlusIcon,
  ResetIcon,
  UploadIcon,
} from './icons'

export function Sidebar() {
  const studio = useStudio()
  const current = studio.garments.find((item) => item.id === studio.garmentId)
  const [selectedSide, setSelectedSide] = useState<ArtworkSide>('front')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [garmentOpen, setGarmentOpen] = useState(false)
  const templateInputRef = useRef<HTMLInputElement>(null)
  const previousCamera = useRef(studio.cameraPreset)
  const previousFrontReady = useRef(Boolean(studio.front.prepared))
  const previousBackReady = useRef(Boolean(studio.back.prepared))

  useEffect(() => {
    const cameraChanged = previousCamera.current !== studio.cameraPreset
    const frontBecameReady = !previousFrontReady.current && Boolean(studio.front.prepared)
    const backBecameReady = !previousBackReady.current && Boolean(studio.back.prepared)
    previousCamera.current = studio.cameraPreset
    previousFrontReady.current = Boolean(studio.front.prepared)
    previousBackReady.current = Boolean(studio.back.prepared)
    if (!cameraChanged && !frontBecameReady && !backBecameReady) return
    if ((studio.cameraPreset === 'back' || studio.cameraPreset === 'back-quarter') && studio.back.prepared) {
      setSelectedSide('back')
    } else if ((studio.cameraPreset === 'front' || studio.cameraPreset === 'front-quarter') && studio.front.prepared) {
      setSelectedSide('front')
    }
  }, [studio.cameraPreset, studio.back.prepared, studio.front.prepared])

  const selected = selectedSide === 'front' ? studio.front : studio.back

  return (
    <aside className="inspector" aria-label="Garment and artwork settings">
      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Garment</h2>
        </div>
        <div className="garment-menu">
          <button
            type="button"
            className="garment-selector"
            aria-expanded={garmentOpen}
            aria-haspopup="listbox"
            aria-label={`Choose garment${current ? `, ${current.label} selected` : ''}`}
            onClick={() => setGarmentOpen((open) => !open)}
          >
            {current ? <img src={current.thumbnailUrl} alt="" /> : <span className="garment-thumb-fallback" />}
            <span className="garment-copy">
              <span className="garment-name">{current?.label ?? 'Select garment'}</span>
              <span className="subtle">{current?.category ?? ' '}</span>
            </span>
            <ChevronIcon />
          </button>
          {garmentOpen ? (
            <ul className="garment-list" role="listbox" aria-label="Garments">
              {studio.garments.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={item.id === studio.garmentId}
                    className={item.id === studio.garmentId ? 'selected' : ''}
                    onClick={() => {
                      setGarmentOpen(false)
                      void studio.selectGarment(item.id)
                    }}
                  >
                    <img src={item.thumbnailUrl} alt="" />
                    <span>
                      <span className="garment-name">{item.label}</span>
                      <span className="subtle">{item.category}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {studio.libraryError ? <p className="error-text">{studio.libraryError}</p> : null}
      </section>

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Artwork</h2>
          {studio.garment?.templateMapping?.enabled ? (
            <button type="button" onClick={() => templateInputRef.current?.click()}>
              <UploadIcon />
              Full template
            </button>
          ) : null}
        </div>
        <input
          ref={templateInputRef}
          className="sr-only"
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
          aria-label="Upload full template"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void studio.uploadTemplate(file)
            event.target.value = ''
          }}
        />
        {studio.template.fileName ? (
          <div className="template-status">
            <span>
              <CheckIcon />
              {studio.template.processing ? 'Processing template' : 'Full template loaded'}
            </span>
            <button type="button" onClick={() => studio.removeTemplate()}>
              Remove
            </button>
          </div>
        ) : null}
        {studio.template.error ? <p className="error-text">{studio.template.error}</p> : null}

        <div className="artwork-grid">
          <ArtworkCard
            side="front"
            label="Front"
            slot={studio.front}
            selected={selectedSide === 'front'}
            onSelect={() => setSelectedSide('front')}
            onUpload={(file) => studio.uploadArtwork('front', file)}
            onRemove={() => studio.removeArtwork('front')}
          />
          <ArtworkCard
            side="back"
            label="Back"
            slot={studio.back}
            selected={selectedSide === 'back'}
            onSelect={() => setSelectedSide('back')}
            onUpload={(file) => studio.uploadArtwork('back', file)}
            onRemove={() => studio.removeArtwork('back')}
          />
        </div>

        {selected.prepared ? (
          <PlacementControls
            side={selectedSide}
            adjustments={selected.adjustments}
            advancedOpen={advancedOpen}
            setAdvancedOpen={setAdvancedOpen}
            updateAdjustments={studio.updateAdjustments}
            resetAdjustments={studio.resetAdjustments}
            fitArtwork={studio.fitArtwork}
            restoreArtwork={studio.restoreArtwork}
          />
        ) : null}

        <button type="button" className="panel-add" onClick={() => studio.setPanelsOpen(!studio.panelsOpen)}>
          <PlusIcon />
          {studio.panelsOpen ? 'Hide panel artwork' : 'Add panel artwork'}
        </button>
        {studio.panelsOpen ? (
          <div className="panel-uploads">
            {studio.panels.length === 0 ? <p className="quiet">No panel regions on this garment.</p> : null}
            {studio.panels.map((panel) => {
              const region = studio.garment?.regions.find((item) => item.id === panel.regionId)
              return (
                <PanelUploadRow
                  key={panel.regionId}
                  label={region?.label ?? panel.regionId}
                  panel={panel}
                  onUpload={(file) => void studio.uploadPanel(panel.regionId, file)}
                  onRemove={() => studio.removePanel(panel.regionId)}
                />
              )
            })}
          </div>
        ) : null}
      </section>

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Fabric</h2>
          <button type="button" onClick={studio.detectColorFromArtwork}>
            Detect color
          </button>
        </div>
        <ColorField
          fabricColor={studio.fabricColor}
          hexDraft={studio.hexDraft}
          setHexDraft={studio.setHexDraft}
          commitHex={studio.commitHex}
          setFabricColor={studio.setFabricColor}
        />
        <label className="check-row">
          <input
            type="checkbox"
            checked={studio.autoColor}
            onChange={(event) => studio.setAutoColor(event.target.checked)}
          />
          Automatic color from artwork
        </label>
        <FabricMaterials />
        <label className="check-row">
          <input
            type="checkbox"
            checked={!studio.zipperVisible}
            onChange={(event) => studio.setZipperVisible(!event.target.checked)}
          />
          Hide 3D zipper if artwork includes zipper
        </label>
        {studio.garment?.pocketDetailToggle && studio.garment.pocketDetailPrefix ? (
          <label className="check-row">
            <input
              type="checkbox"
              checked={!studio.pocketsVisible}
              onChange={(event) => studio.setPocketsVisible(!event.target.checked)}
            />
            Hide 3D pocket seams if artwork includes pockets
          </label>
        ) : null}
      </section>
    </aside>
  )
}

function ArtworkCard({
  side,
  label,
  slot,
  selected,
  onSelect,
  onUpload,
  onRemove,
}: {
  side: ArtworkSide
  label: string
  slot: ArtworkSlotState
  selected: boolean
  onSelect: () => void
  onUpload: (file: File) => Promise<void> | void
  onRemove: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuOpen])

  const takeFile = async (file: File | undefined) => {
    if (!file) return
    if (!isAcceptedArtworkFile(file)) {
      setLocalError('Use a PNG, JPEG, WebP or SVG file.')
      return
    }
    setLocalError(null)
    onSelect()
    await onUpload(file)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    void takeFile(event.dataTransfer.files[0])
  }

  return (
    <div
      className={`art-card${selected ? ' selected' : ''}${dragOver ? ' drag-over' : ''}`}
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
        className="art-select"
        aria-pressed={selected}
        aria-label={slot.prepared ? `Adjust ${label.toLowerCase()} artwork` : `Upload ${label.toLowerCase()} artwork`}
        onClick={() => {
          onSelect()
          if (!slot.fileName) inputRef.current?.click()
        }}
      >
        <div className="art-preview">
          {slot.thumbnailUrl ? <img src={slot.thumbnailUrl} alt="" /> : <span className="art-empty">Upload</span>}
        </div>
      </button>
      <div className="art-card-meta">
        <div>
          <div className="art-label">{label}</div>
          <div className={`art-ok${slot.prepared ? '' : ' pending'}`}>
            {slot.prepared ? <CheckIcon /> : null}
            {slot.processing ? 'Processing' : slot.prepared ? 'Loaded' : 'Empty'}
          </div>
        </div>
        <div className="card-menu" ref={menuRef}>
          <button
            type="button"
            className="icon-btn"
            aria-label={`${label} artwork actions`}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <MoreIcon />
          </button>
          {menuOpen ? (
            <div className="card-menu-pop" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  inputRef.current?.click()
                }}
              >
                {slot.fileName ? 'Replace' : 'Upload'}
              </button>
              {slot.fileName ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onRemove()
                  }}
                >
                  Remove
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
        aria-label={`${label} artwork file`}
        onChange={(event) => {
          void takeFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {slot.error || localError ? <p className="error-text card-error">{slot.error ?? localError}</p> : null}
    </div>
  )
}

function PlacementControls({
  side,
  adjustments,
  advancedOpen,
  setAdvancedOpen,
  updateAdjustments,
  resetAdjustments,
  fitArtwork,
  restoreArtwork,
}: {
  side: ArtworkSide
  adjustments: ArtworkAdjustments
  advancedOpen: boolean
  setAdvancedOpen: (open: boolean | ((current: boolean) => boolean)) => void
  updateAdjustments: (side: ArtworkSide, patch: Partial<ArtworkAdjustments>) => void
  resetAdjustments: (side: ArtworkSide) => void
  fitArtwork: (side: ArtworkSide) => void
  restoreArtwork: (side: ArtworkSide) => Promise<void>
}) {
  const title = side === 'front' ? 'Front placement' : 'Back placement'
  return (
    <div className="placement">
      <div className="placement-head">
        <h3 className="placement-title">
          <MoveIcon />
          <span>{title}</span>
        </h3>
        <button type="button" className="text-btn" onClick={() => resetAdjustments(side)}>
          <ResetIcon />
          Reset
        </button>
      </div>
      <RangeControl
        id={`${side}-offset-x`}
        label="Horizontal"
        value={adjustments.offsetX}
        min={-0.35}
        max={0.35}
        step={0.005}
        display={`${Math.round(adjustments.offsetX * 100)}%`}
        onChange={(value) => updateAdjustments(side, { offsetX: value })}
      />
      <RangeControl
        id={`${side}-offset-y`}
        label="Vertical"
        value={adjustments.offsetY}
        min={-0.35}
        max={0.35}
        step={0.005}
        display={`${Math.round(adjustments.offsetY * 100)}%`}
        onChange={(value) => updateAdjustments(side, { offsetY: value })}
      />
      <RangeControl
        id={`${side}-scale`}
        label="Scale"
        value={adjustments.scale}
        min={0.85}
        max={1.15}
        step={0.005}
        display={`${Math.round(adjustments.scale * 100)}%`}
        onChange={(value) => updateAdjustments(side, { scale: value })}
      />
      <div className="placement-actions">
        <button type="button" onClick={() => fitArtwork(side)}>
          <FitIcon />
          Fit to garment
        </button>
        <button
          type="button"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((open) => !open)}
        >
          Advanced
          <ChevronIcon />
        </button>
      </div>
      {advancedOpen ? (
        <div className="advanced-controls">
          <RangeControl
            id={`${side}-rotation`}
            label="Rotation"
            value={adjustments.rotation}
            min={-25}
            max={25}
            step={0.5}
            display={`${adjustments.rotation}°`}
            onChange={(value) => updateAdjustments(side, { rotation: value })}
          />
          <div className="bg-mode">
            <span>Background removal</span>
            <div className="segment" role="group" aria-label="Background removal">
              <button
                type="button"
                className={adjustments.backgroundRemoval ? 'active' : ''}
                aria-pressed={adjustments.backgroundRemoval}
                onClick={() => updateAdjustments(side, { backgroundRemoval: true })}
              >
                Auto
              </button>
              <button
                type="button"
                className={!adjustments.backgroundRemoval ? 'active' : ''}
                aria-pressed={!adjustments.backgroundRemoval}
                onClick={() => updateAdjustments(side, { backgroundRemoval: false })}
              >
                Off
              </button>
            </div>
          </div>
          {adjustments.backgroundRemoval ? (
            <RangeControl
              id={`${side}-tolerance`}
              label="Removal tolerance"
              value={adjustments.backgroundTolerance}
              min={4}
              max={80}
              step={1}
              display={String(adjustments.backgroundTolerance)}
              onChange={(value) => updateAdjustments(side, { backgroundTolerance: value })}
            />
          ) : null}
          <button type="button" className="text-btn restore-btn" onClick={() => void restoreArtwork(side)}>
            Restore original
          </button>
        </div>
      ) : null}
    </div>
  )
}

function RangeControl({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  onChange: (value: number) => void
}) {
  const fill = ((value - min) / Math.max(max - min, 0.0001)) * 100
  return (
    <div className="control">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--fill' as string]: `${fill}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output htmlFor={id}>{display}</output>
    </div>
  )
}

function ColorField({
  fabricColor,
  hexDraft,
  setHexDraft,
  commitHex,
  setFabricColor,
}: {
  fabricColor: string
  hexDraft: string
  setHexDraft: (value: string) => void
  commitHex: () => void
  setFabricColor: (value: string) => void
}) {
  const pickerId = useId()
  return (
    <div className="color-field">
      <label htmlFor={pickerId} className="swatch" style={{ background: fabricColor }}>
        <span className="sr-only">Base fabric color</span>
      </label>
      <input
        id={pickerId}
        className="color-input"
        type="color"
        value={fabricColor}
        aria-label="Base fabric color"
        onChange={(event) => setFabricColor(event.target.value)}
      />
      <input
        className="hex"
        type="text"
        value={hexDraft}
        aria-label="Fabric color HEX"
        spellCheck={false}
        onChange={(event) => setHexDraft(event.target.value)}
        onBlur={commitHex}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commitHex()
        }}
      />
      <ChevronIcon />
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
  panel: { thumbnailUrl: string | null; fileName?: string | null; error: string | null }
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <PanelUploadInner label={label} panel={panel} inputRef={inputRef} onUpload={onUpload} onRemove={onRemove} />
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
      {panel.thumbnailUrl ? <img src={panel.thumbnailUrl} alt="" /> : null}
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onUpload(file)
          event.target.value = ''
        }}
      />
      <div className="panel-actions">
        <button type="button" onClick={() => inputRef.current?.click()}>
          {panel.thumbnailUrl ? 'Replace' : 'Upload'}
        </button>
        {panel.thumbnailUrl ? (
          <button type="button" onClick={onRemove}>
            Remove
          </button>
        ) : null}
      </div>
      {panel.error ? <p className="error-text">{panel.error}</p> : null}
    </div>
  )
}
