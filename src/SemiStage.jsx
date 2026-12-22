import React,{useRef} from 'react'
import {Check,ArrowRight,RotateCcw} from 'lucide-react'
import {semiSteps,semiTrack} from './semiconductors'
import {Comparison} from './sci/experiment/Comparison'
import {Devices} from './sci/experiment/Devices'
import {DeviceLab} from './lab/DeviceLab'
export function SemiStage({ l, b, update, reset, settings, test, done, openGuide }) {
  // Lessons 01–03 (Silicon, Junction, Gate) run on the Physics-First Quantum & Multiscale Continuum Laboratory!
  const isPhysicsLab = ['Silicon','Junction','Gate'].includes(l.id)
  const Experiment=l.id==='Silicon'?Comparison:Devices
  const bRef = useRef(b)
  bRef.current = b

  {
    const steps = semiSteps(l, b)
    const currentIdx = steps.findIndex(st => !st.done)
    const activeStep = currentIdx >= 0 ? steps[currentIdx] : null
    const allDone = currentIdx === -1
    return (
      <div className="stageWrap semiWrap qEmbeddedWrap">
        <div className={'semiCoach glass qEmbeddedCoach' + (allDone ? ' complete' : '')}>
          {activeStep ? (
            <>
              <span className="stepPill">Step {currentIdx + 1} / {steps.length}</span>
              <p>{activeStep.coach}</p>
              <button className="coachCta" onClick={openGuide}>Guided course <ArrowRight size={14}/></button>
            </>
          ) : (
            <>
              <span className="stepPill donePill"><Check size={13} strokeWidth={3} /> Ready</span>
              <p>All numerical experiments verified in <strong>{l.title}</strong>!</p>
              <button className="coachCta" onClick={test}>
                {done ? 'Review & Next' : `Claim +${l.xp} XP`} <ArrowRight size={14} />
              </button>
            </>
          )}
          {reset && (
            <button type="button" className="iconbtn semiResetBtn" title="Reset experiment" aria-label="Reset experiment" onClick={reset}>
              <RotateCcw size={15} />
            </button>
          )}
        </div>
        {isPhysicsLab ? <Experiment key={l.id} embedded initial={l.id==='Gate'?'MOS 1D':'PN'}
          onDiscovery={m => {
            const cur = bRef.current
            const next = semiTrack(l.id, cur, m)
            if (next !== cur) update(next)
          }}
        /> : <DeviceLab key={l.id} id={l.id} b={b} update={update}/>}
      </div>
    )
  }

}
