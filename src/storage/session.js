import { localLibrary, loadHistory, save, restore } from './indexed-db.js'

const failure = '자동 저장 실패 · 현재 그림이나 그림 목록을 파일로 저장해 주세요.'
const conflicts = {
  copy: '다른 탭에서 바꾼 그림을 보호하려고 이 탭의 편집을 별도 그림으로 저장했어요. 새로고침하면 최신 목록을 볼 수 있어요.',
  stale:
    '다른 탭에서 그림이 변경되거나 삭제됐어요. 다른 탭의 변경을 유지했어요. 새로고침하면 최신 목록을 볼 수 있어요.',
}
const recovered =
  '일부 그림의 저장 기록을 열지 못했어요. 알림을 확인한 뒤에도 그림 목록에서 복구 데이터를 받을 수 있어요.'

// Remember only the affected revisions. A new problem with the same drawing
// must still be reported, and the original records stay in IndexedDB.
const recoveryKey = 'hydraw-reviewed-recovery'
function reviewedDamage() {
  try {
    return new Set(JSON.parse(localStorage.getItem(recoveryKey)))
  } catch {
    return new Set()
  }
}
const damageKey = ({ id, head }) =>
  JSON.stringify([String(id), typeof head?.revision === 'string' ? head.revision : null])

export async function startSession(state, notify, status) {
  let library
  try {
    library = await restore(state.doc)
  } catch {
    library = localLibrary(state.doc)
    library.failed = true
  }
  const { drawings } = library
  state.doc = drawings.history.get()
  const reviewed = reviewedDamage()
  const damageWarning = () => (library.damaged.some((d) => !reviewed.has(damageKey(d))) ? recovered : '')
  let warning = damageWarning()
  let token = 0
  let pending
  const loading = new Map()
  const session = {
    drawings,
    saved: library.failed ? 'failed' : 'saved',
    recovery: library.failed ? failure : warning,
    recoveryBackup: library.damaged.length ? { drawings: library.damaged } : null,
    acknowledgeRecovery() {
      if (session.saved !== 'saved') return
      if (warning === recovered) {
        for (const d of library.damaged) reviewed.add(damageKey(d))
        try {
          localStorage.setItem(recoveryKey, JSON.stringify([...reviewed]))
        } catch {}
      }
      warning = session.recovery = damageWarning()
      status()
    },
    ensureDrawing(id) {
      if (drawings.isLoaded(id)) return Promise.resolve(true)
      if (!drawings.histories.has(id)) return Promise.resolve(false)
      if (!loading.has(id))
        loading.set(
          id,
          load(id).finally(() => loading.delete(id)),
        )
      return loading.get(id)
    },
    async ensureAll() {
      // Bound the number of raw, unvalidated edit logs held during backup.
      for (const id of drawings.histories.keys()) {
        if (!drawings.isLoaded(id) && !(await session.ensureDrawing(id))) return false
      }
      return true
    },
    persist() {
      token++
      session.saved = 'saving'
      status()
      pending ??= flush()
      return pending
    },
  }
  async function load(id) {
    let issue
    try {
      issue = await loadHistory(library, id)
    } catch {
      // A failed read is retryable and does not imply a corrupt drawing.
      notify('저장된 그림을 불러오지 못했어요. 다시 시도해 주세요.')
      return false
    }
    if (!issue) return true
    if (issue === 'damaged') session.recoveryBackup = { drawings: library.damaged }
    warning = issue === 'damaged' ? damageWarning() : conflicts[issue]
    if (session.saved !== 'failed') session.recovery = warning
    if (warning) notify(warning)
    status()
    return false
  }
  // One transaction at a time. Changes arriving during a write coalesce
  // into the next transaction and cannot be marked saved by this one.
  async function flush() {
    let n, ok
    let conflict
    do {
      n = token
      try {
        const issue = await save(library)
        if (issue) conflict = issue
        ok = true
      } catch {
        ok = false
      }
      if (!state.comicDraft && !state.animation) state.doc.docId = drawings.id()
    } while (n !== token)
    pending = undefined
    session.saved = ok ? 'saved' : 'failed'
    if (ok) warning = conflicts[conflict] || damageWarning()
    const message = ok ? warning : failure
    if (message && session.recovery !== message) notify(message)
    session.recovery = message
    status()
    return ok
  }
  if (session.recovery) notify(session.recovery)
  return session
}
