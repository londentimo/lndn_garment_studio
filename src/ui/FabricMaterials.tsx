import { useId, useState } from 'react'
import { FABRIC_PRESETS, FABRIC_PRESET_LIST, isFabricPresetId, type FabricPresetId } from '../materials/fabricPresets'
import { useStudio } from '../state/StudioContext'
import { ChevronIcon, ResetIcon } from './icons'

export function FabricMaterials() {
  const studio = useStudio()
  const [perRegion, setPerRegion] = useState(false)
  const zones = studio.fabricZones
  if (zones.length === 0) return null
  const grouped = zones.some((zone) => zone.regions.length > 1)
  const showRegions = grouped && perRegion

  return (
    <div className="fabric-materials" role="group" aria-label="Fabric materials">
      <div className="fabric-materials-head">
        <h3>Material</h3>
        {studio.fabricCustomized ? (
          <button type="button" className="text-btn" aria-label="Reset fabric materials" onClick={studio.resetFabricPresets}>
            <ResetIcon />
            Reset
          </button>
        ) : null}
      </div>
      {showRegions
        ? zones.flatMap((zone) =>
            zone.regions.map((id) => (
              <MaterialRow
                key={id}
                label={studio.garment?.regions.find((region) => region.id === id)?.label ?? id}
                value={studio.fabricAssignment[id]}
                wide
                onChange={(preset) => studio.setFabricPreset([id], preset)}
              />
            )),
          )
        : zones.map((zone) => {
            const first = studio.fabricAssignment[zone.regions[0]] ?? zone.preset
            const mixed = zone.regions.some((id) => studio.fabricAssignment[id] !== first)
            return (
              <MaterialRow
                key={zone.id}
                label={zone.label}
                value={mixed ? null : first}
                onChange={(preset) => studio.setFabricPreset(zone.regions, preset)}
              />
            )
          })}
      <div className="fabric-materials-foot">
        {grouped ? (
          <button type="button" className="text-btn" aria-pressed={perRegion} onClick={() => setPerRegion(!perRegion)}>
            {perRegion ? 'Show grouped regions' : 'Edit individual regions'}
          </button>
        ) : null}
        {studio.viewMode === 'color-check' ? <p className="subtle">Material effects are off in Color check.</p> : null}
      </div>
    </div>
  )
}

function MaterialRow({
  label,
  value,
  wide = false,
  onChange,
}: {
  wide?: boolean
  label: string
  value: FabricPresetId | null
  onChange: (preset: FabricPresetId) => void
}) {
  const id = useId()
  return (
    <div className={`fabric-material-row${wide ? ' wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="fabric-select">
        <select
          id={id}
          value={value ?? ''}
          title={value ? `${FABRIC_PRESETS[value].label}: ${FABRIC_PRESETS[value].description}` : 'Mixed materials'}
          onChange={(event) => {
            if (isFabricPresetId(event.target.value)) onChange(event.target.value)
          }}
        >
          {value ? null : (
            <option value="" disabled>
              Mixed
            </option>
          )}
          {FABRIC_PRESET_LIST.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>
        <ChevronIcon />
      </div>
    </div>
  )
}
