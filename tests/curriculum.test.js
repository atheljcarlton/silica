import test from 'node:test'
import assert from 'node:assert/strict'
import { hardware } from '../src/hardware.js'
import { software } from '../src/software.js'
import { boardFor, checkMos, checkLatch } from '../src/board.js'
import { checkChip, softwareCheck } from '../src/engine.js'

test('all 38 hardware lessons: starters fail and reference solutions pass', async () => {
  for (const l of hardware) {
    const starter = boardFor(l, false)
    let starterPassed = false
    try {
      const r = l.type === 'mos' ? checkMos(l, starter) : l.type === 'latch' ? checkLatch(starter) : await checkChip(l, starter)
      starterPassed = r.ok
    } catch {
      starterPassed = false
    }
    assert.equal(starterPassed, false, `Hardware starter ${l.id} should not pass unchanged`)

    const solved = boardFor(l, true)
    const res = l.type === 'mos' ? checkMos(l, solved) : l.type === 'latch' ? checkLatch(solved) : await checkChip(l, solved)
    assert.equal(res.ok, true, `Hardware solution ${l.id} failed: ${res.message || JSON.stringify(res.rows?.find(r => !r.ok))}`)
  }
})

test('all 24 software lessons: starters fail and reference solutions pass', async () => {
  for (const l of software) {
    let starterPassed = false
    try {
      starterPassed = (await softwareCheck(l, l.start)).ok
    } catch {
      starterPassed = false
    }
    assert.equal(starterPassed, false, `Software starter ${l.id} should not pass unchanged`)

    const res = await softwareCheck(l, l.solution)
    assert.equal(res.ok, true, `Software solution ${l.id} failed: ${res.message || JSON.stringify(res.rows?.find(r => !r.ok))}`)
  }
})
