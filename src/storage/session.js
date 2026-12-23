import { Drawings } from './drawings.js'
import { save, restore } from './indexed-db.js'

export async function startSession(state, notify, status) {
  let drawings
  try {
    drawings = new Drawings(state.doc, await restore())
  } catch {
    notify('자동 저장한 그림을 열지 못했어요.')
    drawings = new Drawings(state.doc)
  }
  state.doc = drawings.history.get()
  let token = 0
  const session = {
    drawings,
    saved: 'CloudCheck',
    async persist() {
      const n = ++token
      session.saved = 'Loader'
      status()
      try {
        await save(drawings)
        if (n !== token) return
        session.saved = 'CloudCheck'
      } catch {
        if (n !== token) return
        session.saved = 'CloudOff'
        notify('자동 저장 실패 · 프로젝트 파일을 내려받아 주세요.')
      }
      status()
    },
  }
  return session
}
