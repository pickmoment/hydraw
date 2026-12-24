import { localLibrary, save, restore, recoveryBackup } from './indexed-db.js'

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
  let warning = library.damaged.length || library.brokenLegacy || library.recoveryKey ? recovered : ''
  let token = 0
  let pending
  const session = {
    drawings,
    saved: library.failed ? 'CloudOff' : 'CloudCheck',
    recovery: library.failed ? failure : warning,
    get hasRecoveryBackup() {
      return !!(library.damaged.length || library.brokenLegacy || library.recoveryKey)
    },
    recoveryBackup: () => recoveryBackup(library),
    persist() {
      token++
      session.saved = 'Loader'
      status()
      pending ??= flush()
      return pending
    },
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
    session.saved = ok ? 'CloudCheck' : 'CloudOff'
    const message = ok ? warning : failure
    if (message && session.recovery !== message) notify(message)
    session.recovery = message
    status()
    return ok
  }
  if (session.recovery) notify(session.recovery)
  return session
}
