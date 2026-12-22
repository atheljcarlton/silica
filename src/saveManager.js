// Persistent Workspace Auto-Save, Named Checkpoints & Portable Project Export/Import
//
// Lets learners build the entire computer from transistors to Hack Computer over multiple sessions,
// auto-saving every wire & layout locally, creating named milestone checkpoints along the way,
// and exporting/importing portable .silica.json project files.

export const WORKSPACE_KEY = 'silica-lab-v1'
export const CHECKPOINTS_KEY = 'silica-checkpoints-v1'
export const GUIDE_KEY = 'silica.guide.1'
export const MYSTERIES_KEY = 'silica_physics_mysteries_v1'
const EXTRA_KEYS = [GUIDE_KEY, MYSTERIES_KEY]
const MAX_CHECKPOINTS = 20

function getStore(customStorage) {
  if (customStorage) return customStorage
  return typeof localStorage !== 'undefined' ? localStorage : null
}

export function loadWorkspace(defaults, customStorage) {
  const store = getStore(customStorage)
  if (!store) return defaults
  try {
    const raw = store.getItem(WORKSPACE_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return defaults
    return {
      ...defaults,
      ...parsed,
      done: parsed.done || {},
      boards: parsed.boards || {},
      settings: { ...defaults.settings, ...(parsed.settings || {}) }
    }
  } catch {
    return defaults
  }
}

export function saveWorkspace(data, customStorage) {
  const store = getStore(customStorage)
  const savedAt = new Date().toISOString()
  if (!store) return { ok: false, savedAt }
  try {
    store.setItem(WORKSPACE_KEY, JSON.stringify({ ...data, savedAt }))
    return { ok: true, savedAt }
  } catch {
    return { ok: false, savedAt }
  }
}

export function listCheckpoints(customStorage) {
  const store = getStore(customStorage)
  if (!store) return []
  try {
    const raw = store.getItem(CHECKPOINTS_KEY)
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

export function createCheckpoint(name, data, meta = {}, customStorage) {
  const store = getStore(customStorage)
  const savedAt = new Date().toISOString()
  const cp = {
    id: 'cp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name: (name || '').trim() || `Checkpoint (${meta.chipsBuilt ?? 0}/${meta.totalChips ?? 38} chips)`,
    savedAt,
    lessonId: data.id,
    chipsBuilt: meta.chipsBuilt ?? 0,
    totalChips: meta.totalChips ?? 38,
    xp: meta.xp ?? 0,
    data: structuredClone(data)
  }
  const next = [cp, ...listCheckpoints(store)].slice(0, MAX_CHECKPOINTS)
  let savedList = next
  let ok = true
  if (store) {
    try {
      store.setItem(CHECKPOINTS_KEY, JSON.stringify(next))
    } catch {
      ok = false
      for (const limit of [6, 3, 1]) {
        const trimmed = next.slice(0, limit)
        try {
          store.setItem(CHECKPOINTS_KEY, JSON.stringify(trimmed))
          savedList = trimmed
          ok = true
          break
        } catch {}
      }
      if (!ok) {
        savedList = listCheckpoints(store)
      }
    }
  }
  return { checkpoint: ok ? cp : null, list: savedList, ok }
}

export function deleteCheckpoint(id, customStorage) {
  const store = getStore(customStorage)
  const next = listCheckpoints(store).filter(c => c.id !== id)
  if (store) {
    try {
      store.setItem(CHECKPOINTS_KEY, JSON.stringify(next))
    } catch {}
  }
  return next
}

export function readProjectExtras(customStorage) {
  const store = getStore(customStorage)
  const extras = {}
  if (!store) return extras
  for (const k of EXTRA_KEYS) {
    try {
      const raw = store.getItem(k)
      if (raw != null) extras[k] = raw
    } catch {}
  }
  return extras
}

export function applyProjectExtras(extras, customStorage) {
  const store = getStore(customStorage)
  if (!store || !extras || typeof extras !== 'object') return false
  let applied = false
  for (const k of EXTRA_KEYS) {
    if (extras[k] !== undefined && extras[k] !== null) {
      try {
        const val = typeof extras[k] === 'string' ? extras[k] : JSON.stringify(extras[k])
        store.setItem(k, val)
        applied = true
      } catch {}
    }
  }
  return applied
}

export function serializeProject(data, meta = {}, customStorage) {
  const extras = meta.extras ? { ...readProjectExtras(customStorage), ...meta.extras } : readProjectExtras(customStorage)
  return JSON.stringify(
    {
      format: 'silica-project-v1',
      exportedAt: new Date().toISOString(),
      chipsBuilt: meta.chipsBuilt ?? 0,
      totalChips: meta.totalChips ?? 38,
      xp: meta.xp ?? 0,
      workspace: data,
      extras
    },
    null,
    2
  )
}

export function extractProjectExtras(text) {
  try {
    const parsed = JSON.parse(text)
    if (parsed?.format === 'silica-project-v1' && parsed.extras && typeof parsed.extras === 'object') {
      return parsed.extras
    }
  } catch {}
  return {}
}

export function parseProject(text, validLessonMap) {
  const parsed = JSON.parse(text)
  const ws = parsed?.format === 'silica-project-v1' ? parsed.workspace : parsed
  if (!ws || typeof ws !== 'object' || !ws.boards || !ws.done || !ws.settings) {
    throw new Error('Invalid Silica project file.')
  }
  const clean = {
    ...ws,
    done: ws.done || {},
    boards: ws.boards || {},
    settings: ws.settings || {}
  }
  if (validLessonMap && !validLessonMap[clean.id]) {
    clean.id = Object.keys(validLessonMap)[0]
  }
  return clean
}
