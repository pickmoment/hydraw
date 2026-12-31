import './editor.css'
import './art.css'
import './speech.css'
import './studio.css'
import { emptyLibrary } from '../ui/project-launcher.js'
import { newBook, presets } from './model.js'
import { comicsDB, readBook } from './store.js'
import { launcher } from './ui.js'
import { sampleScript } from './speech.js'
import { storyboard } from './story.js'
import { decodeAssets, drawPage } from './render.js'
import { editBook } from './editor.js'

function sampleBook(preset, title) {
  const book = newBook(preset, title)
  book.pages = storyboard(
    book,
    sampleScript,
    document.createElement('canvas').getContext('2d'),
    book.mode === 'scroll' ? 1 : 4,
  )
  return book
}

export async function openComic(context, switchMode) {
  const { session, state, editComicDrawing } = context
  const db = await comicsDB().catch(() => null)
  if (context.modal.open || context.input.isDragging()) {
    db?.close()
    return
  }
  function edit(book, images, fresh = false) {
    context.comic = editBook(book, images, db, session, state, home, editComicDrawing, switchMode, fresh)
  }
  async function home(mode) {
    const books = db ? await db.list() : []
    books.sort((a, b) => b.time - a.time)
    const el = launcher(books, !db)
    drawPage(el.querySelector('.example-card canvas'), sampleBook(presets[0]), 0, new Map(), 0.18)
    let busy = false
    if (mode === 'list') el.querySelector('.launcher-switch [data-view=resume]').click()
    for (const button of el.querySelectorAll('[data-open]')) {
      if (books[button.dataset.open].id === context.comic.id) {
        const remove = button.nextElementSibling
        remove.disabled = true
        remove.title = '편집 중인 작품입니다'
      }
    }
    async function start(load) {
      if (busy) return
      busy = true
      try {
        const book = await load()
        if (book.id === context.comic.id) return el.close()
        const images = await decodeAssets(book)
        if (!el.open) return
        el.close()
        context.comic.destroy()
        edit(book, images)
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
        return start(() => (cmd === 'demo' ? sampleBook(preset, title) : newBook(preset, title)))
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
          button.closest('.launcher-row').remove()
          const list = el.querySelector('.toon-books')
          if (!list.children.length) list.innerHTML = emptyLibrary()
        } catch {
          alert('작품을 삭제하지 못했어요.')
        }
      }
    }
    if (mode === 'openFile') el.querySelector('[data-cmd=import]').click()
  }
  edit(newBook(presets[0], '새 만화'), new Map(), true)
}
