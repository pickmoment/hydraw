import { localLibrary, loadHistory, save, restore } from './indexed-db.js'

const failure = '자동 저장 실패 · 현재 그림이나 그림 목록을 파일로 저장해 주세요.'
const conflicts = {
  copy: '다른 탭에서 바꾼 그림을 보호하려고 이 탭의 편집을 별도 그림으로 저장했어요. 새로고침하면 최신 목록을 볼 수 있어요.',
  stale:
    '다른 탭에서 그림이 변경되거나 삭제됐어요. 다른 탭의 변경을 유지했어요. 새로고침하면 최신 목록을 볼 수 있어요.',
}
const recovered =
  '일부 저장 기록을 열지 못해 읽을 수 있는 그림만 열었어요. 원본 복구 데이터를 내려받을 수 있어요.'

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
  let warning = library.damaged.length ? recovered : ''
  let token = 0
  let pending
  const loading = new Map()
  const session = {
    drawings,
    saved: library.failed ? 'failed' : 'saved',
    recovery: library.failed ? failure : warning,
    recoveryBackup: library.damaged.length ? { drawings: library.damaged } : null,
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
    warning = issue === 'damaged' ? recovered : conflicts[issue]
    if (session.saved !== 'failed') session.recovery = warning
    notify(warning)
    status()
    return false
  }
  // One transaction at a time. Changes arriving during a write coalesce
  // into the next transaction and cannot be marked saved by this one.
  async function flush() {
    let n, ok
    do {
      n = token
      try {
        const conflict = await save(library)
        if (conflict) warning = conflicts[conflict]
        ok = true
      } catch {
        ok = false
      }
      state.doc.docId = drawings.id()
    } while (n !== token)
    pending = undefined
    session.saved = ok ? 'saved' : 'failed'
    const message = ok ? warning : failure
    if (message && session.recovery !== message) notify(message)
    session.recovery = message
    status()
    return ok
  }
  if (session.recovery) notify(session.recovery)
  return session
}
