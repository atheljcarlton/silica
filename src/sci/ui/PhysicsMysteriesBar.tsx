// Interactive 8-Mystery Guided Discovery Bar + Global Silicon Physics Strip
//
// Compact, zero-wall-of-text laboratory guidance + shared Material / Temp / Oxide environment
// synchronized live with the 92.9M-MOSFET Full Die!

import React, { useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, Compass, Flame, Layers, Sparkles } from 'lucide-react'
import { PHYSICS_MYSTERIES, type MysteryLabTarget } from '../physics/mysteries'
import {
  computeStackPhysics,
  MATERIALS,
  type GlobalPhysicsEnv,
  type MaterialId,
} from '../physics/materials'

export function PhysicsMysteriesBar({
  solved,
  activeLab,
  env,
  onChangeEnv,
  onJumpLab,
  onOpenChip,
  onOpenFullDie,
}: {
  solved: Record<string, boolean>
  activeLab: MysteryLabTarget
  env: GlobalPhysicsEnv
  onChangeEnv: (patch: Partial<GlobalPhysicsEnv>) => void
  onJumpLab: (lab: MysteryLabTarget) => void
  onOpenChip?: (id: string) => void
  onOpenFullDie?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const solvedCount = PHYSICS_MYSTERIES.filter((m) => solved[m.id]).length
  const currentMystery =
    PHYSICS_MYSTERIES.find((m) => m.lab === activeLab && !solved[m.id]) ||
    PHYSICS_MYSTERIES.find((m) => !solved[m.id]) ||
    PHYSICS_MYSTERIES[PHYSICS_MYSTERIES.length - 1]
  const derived = computeStackPhysics(env)

  return (
    <div className="sciGlobalStrip">
      <div className="sciStripTop">
        {/* Global Shared Semiconductor Environment (Propagates Bottom-Up into Full Die!) */}
        <div className="sciEnvControls">
          <span className="sciEnvTag">
            <Flame size={12} /> Substrate
          </span>
          <div className="sciSegBtns">
            {(['Si', 'Ge', 'SiC'] as MaterialId[]).map((m) => (
              <button
                key={m}
                className={env.material === m ? 'on' : ''}
                title={MATERIALS[m].note}
                onClick={() => onChangeEnv({ material: m })}
              >
                {m}
              </button>
            ))}
          </div>
          <label className="sciInlineSlider" title="Die temperature (propagates to PN, TCAD & 92.9M Full Die!)">
            <span>T = <code>{env.tempK} K</code></span>
            <input
              type="range"
              min={200}
              max={600}
              step={10}
              value={env.tempK}
              onChange={(e) => onChangeEnv({ tempK: Number(e.target.value) })}
            />
          </label>
          <label className="sciInlineSlider" title="Gate oxide thickness t_ox (shrink < 1.1 nm to trigger WKB tunneling!)">
            <span>t_ox = <code>{env.toxNm.toFixed(1)} nm</code></span>
            <input
              type="range"
              min={0.8}
              max={5.0}
              step={0.1}
              value={env.toxNm}
              onChange={(e) => onChangeEnv({ toxNm: Number(e.target.value) })}
            />
          </label>
          <span
            className={'sciEnvStatus ' + derived.status}
            title={`E_g=${derived.egEv.toFixed(2)} eV, n_i=${derived.niCm3.toExponential(1)} cm⁻³, Die f_max=${derived.fullDieMaxClockMhz.toFixed(0)} MHz`}
          >
            E_g={derived.egEv.toFixed(2)}eV · Die {derived.fullDieMaxClockMhz.toFixed(0)} MHz · {derived.statusLabel}
          </span>
        </div>

        {/* Guided Discovery Quest Pill */}
        <div className="sciMysteryToggleWrap">
          <button
            className="sciMysteryPill"
            onClick={() => setExpanded((v) => !v)}
            title="Open the 8 Guided Physics Mysteries discovery quests"
          >
            <Sparkles size={13} />
            <span>
              Physics Mysteries <b>{solvedCount}/{PHYSICS_MYSTERIES.length}</b>
            </span>
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {onOpenFullDie && (
            <button
              className="sciMiniBtn"
              onClick={onOpenFullDie}
              title="Test this exact substrate & temperature on the running 92.9M-MOSFET Hack Computer!"
            >
              <Compass size={12} /> Test on Full Die
            </button>
          )}
        </div>
      </div>

      {/* Single-line active quest nudge when collapsed */}
      {!expanded && currentMystery && (
        <div className="sciQuestNudge">
          <span>
            <b>Mystery {currentMystery.number}: {currentMystery.title}</b> — {currentMystery.prompt}
          </span>
          <div className="sciBtnRow">
            {currentMystery.lab !== activeLab && (
              <button className="sciMiniBtn" onClick={() => onJumpLab(currentMystery.lab)}>
                Go to Lab
              </button>
            )}
            <code>{currentMystery.targetMetric}</code>
          </div>
        </div>
      )}

      {/* Expanded 8-Mystery Interactive Board */}
      {expanded && (
        <div className="sciMysteryDrawer">
          <div className="sciMysteryGrid">
            {PHYSICS_MYSTERIES.map((m) => {
              const isDone = !!solved[m.id]
              return (
                <button
                  key={m.id}
                  className={'sciMysteryCard' + (isDone ? ' done' : '') + (m.lab === activeLab ? ' here' : '')}
                  onClick={() => {
                    onJumpLab(m.lab)
                    setExpanded(false)
                  }}
                >
                  <div className="sciMysteryCardHead">
                    <strong>
                      {isDone ? <CheckCircle2 size={13} className="good" /> : <em>#{m.number}</em>} {m.title}
                    </strong>
                    <code>{m.targetMetric}</code>
                  </div>
                  <p>{m.prompt}</p>
                  <small>Hint: {m.clue}</small>
                </button>
              )
            })}
          </div>
          {solvedCount >= 4 && onOpenChip && (
            <div className="sciQuestFooter">
              <span>You’ve unlocked {solvedCount}/8 semiconductor physics discoveries! Ready to wire real CMOS silicon?</span>
              <button className="sciPrimaryBtn" onClick={() => onOpenChip('Inverter')}>
                <Layers size={13} /> Build CMOS Inverter in Chapter 01
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
