import { History } from './history.js'
import { save, restore } from './indexed-db.js'
import { openProject } from './project.js'

export async function startSession(state, notify) {
  let history
  try {
    const data = await restore()
    if (data) {
      history = openProject(data)
      state.doc = history.get()
    }
  } catch {
    notify('자동 저장한 그림을 열지 못했어요.')
  }
  history ??= new History(state.doc)
  let token = 0
  const session = {
    history,
    saved: 'CloudCheck',
    async persist(status) {
      const n = ++token
      session.saved = 'Loader'
      status()
      try {
        await save(session.history)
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
