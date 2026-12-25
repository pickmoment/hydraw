import './editor.css'
import './art.css'
import './speech.css'
import './studio.css'
import { newBook } from './model.js'
import { comicsDB, readBook } from './store.js'
import { launcher } from './ui.js'
import { sampleScript } from './speech.js'
import { storyboard } from './story.js'
import { decodeAssets } from './render.js'
import { editBook } from './editor.js'

export async function openComic(session, state, editDrawing) {
  if (document.querySelector('.toon-editor,.toon-pop')) return
  const db = await comicsDB().catch(() => null)
  async function home() {
    const books = db ? await db.list() : []
    books.sort((a, b) => b.time - a.time)
    const el = launcher(books, !db)
    let busy = false
    el.addEventListener('close', () => {
      if (!busy) db?.close()
    })
    async function start(load) {
      if (busy) return
      busy = true
      try {
        const book = await load()
        const images = await decodeAssets(book)
        if (!el.open) {
          db?.close()
          return
        }
        editBook(book, images, db, session, state, home, editDrawing)
        el.close()
      } catch (error) {
        busy = false
        console.error(error)
        alert('만화를 열지 못했어요. 만화 파일과 저장 상태를 확인해 주세요.')
      }
    }
    el.onclick = async (e) => {
      const button = e.target.closest('button')
      if (!button || busy) return
      if (button.dataset.open != null) return start(() => db.read(books[button.dataset.open].id))
      const [cmd, idx] = button.dataset.cmd?.split(':') ?? []
      if (cmd === 'new' || cmd === 'demo') {
        const preset = el.getFormat()
        if (!preset) return
        const title =
          el.querySelector('.toon-title').value.trim() || (cmd === 'demo' ? '모모의 아침' : preset[0])
        return start(() => {
          const book = newBook(preset, title)
          if (cmd === 'demo')
            book.pages = storyboard(
              book,
              sampleScript,
              document.createElement('canvas').getContext('2d'),
              book.mode === 'scroll' ? 1 : 4,
            )
          return book
        })
      }
      if (cmd === 'import') {
        const file = document.createElement('input')
        file.type = 'file'
        file.accept = '.hydraw-comic,application/json'
        file.onchange = () => {
          if (file.files[0]) start(async () => readBook(await file.files[0].text()))
        }
        file.click()
      }
      if (cmd === 'remove' && confirm('‘' + books[idx].title + '’ 작품을 이 브라우저에서 삭제할까요?')) {
        try {
          await db.remove(books[idx].id)
          button.closest('.toon-row').remove()
        } catch {
          alert('작품을 삭제하지 못했어요.')
        }
      }
    }
  }
  await home()
}
