import { uid, usedAssets } from './model.js'

export function comicsDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('hydraw-comics-v2', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('books')
      req.result.createObjectStore('titles')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      function run(write, callback) {
        return new Promise((done, fail) => {
          const tx = db.transaction(['books', 'titles'], write ? 'readwrite' : 'readonly')
          const request = callback(tx.objectStore('books'), tx.objectStore('titles'))
          tx.oncomplete = () => done(request.result)
          tx.onabort = () => fail(tx.error)
        })
      }
      resolve({
        list: () => run(false, (_, titles) => titles.getAll()),
        read: (id) => run(false, (books) => books.get(id)),
        remove: (id) =>
          run(true, (books, titles) => {
            books.delete(id)
            return titles.delete(id)
          }),
        save: (book) =>
          run(true, (books, titles) => {
            const { id, title, mode, width, height } = book
            titles.put(
              { id, title, mode, width, height, count: book.pages.length, time: Date.now() },
              id,
            )
            return books.put(compact(book), id)
          }),
        close: () => db.close(),
      })
    }
  })
}

export function compact(book) {
  const assets = Object.fromEntries(Array.from(usedAssets(book), (id) => [id, book.assets[id]]))
  return { ...book, assets }
}

export function readBook(text) {
  const book = JSON.parse(text)
  function check(ok) {
    if (!ok) throw Error('만화 프로젝트 형식을 확인해 주세요.')
  }
  const size = (n) => Number.isInteger(n) && n >= 320 && n <= 4096
  const number = (n) => Number.isFinite(n) && Math.abs(n) <= 100000
  const list = (xs) => Array.isArray(xs) && xs.length > 0
  const box = (x) => [x.x, x.y, x.w, x.h].every(number) && x.w > 0 && x.h > 0
  const fraction = (n) => number(n) && n >= 0 && n <= 1
  const point = (p) => Array.isArray(p) && p.length === 2 && p.every(fraction)
  const color = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)
  function panel(p) {
    check(!p.notes || (Array.isArray(p.notes) && p.notes.every((t) => typeof t === 'string')))
    check(box(p) && Array.isArray(p.items) && p.cell?.length === 4 && p.cell.every(fraction))
    check(p.cell[0] < p.cell[2] && p.cell[1] < p.cell[3])
    check(!p.shape || (list(p.shape) && p.shape.length >= 3 && p.shape.every(point)))
    check(
      !p.background || (p.background.type === 'background' && typeof p.background.scene === 'string'),
    )
    const ids = new Set()
    for (const i of p.items) {
      check(
        box(i) && ['bubble', 'sound', 'actor', 'effect', 'image', 'drawing', 'stroke'].includes(i.type),
      )
      check(typeof i.id === 'string' && i.id && !ids.has(i.id))
      ids.add(i.id)
      if (i.opacity != null) check(fraction(i.opacity))
      if (i.type === 'stroke')
        check(
          list(i.points) && i.points.every(point) && number(i.weight) && i.weight > 0 && color(i.color),
        )
      if (i.type === 'image' || i.type === 'drawing') {
        check(typeof i.asset === 'string' && Object.hasOwn(book.assets, i.asset))
        const asset = book.assets[i.asset]
        if (i.type === 'image')
          check(typeof asset === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(asset))
        else check(asset?.records?.length === 1 && asset.index === 0)
      }
      if (i.type === 'sound' || i.type === 'bubble') {
        check(typeof i.text === 'string' && number(i.fontSize) && i.fontSize > 0)
        check([i.tailX, i.tailY, i.stroke, i.padding].every(number) && i.stroke >= 0 && i.padding >= 0)
      } else check(i.text == null)
    }
  }
  check(
    book.version === 2 &&
      typeof book.title === 'string' &&
      size(book.width) &&
      size(book.height) &&
      ['pages', 'scroll'].includes(book.mode),
  )
  check(list(book.pages) && Array.isArray(book.shelf) && typeof book.signature === 'string')
  function validatePage(page) {
    check(
      size(page.height) &&
        list(page.panels) &&
        [page.margin, page.gutter, page.border, page.radius, page.gap].every((n) => number(n) && n >= 0),
    )
    check(color(page.paper) && color(page.ink))
    page.panels.forEach(panel)
  }
  book.pages.forEach(validatePage)
  for (const entry of book.shelf) {
    check(
      typeof entry.name === 'string' &&
        ['actor', 'scene', 'cover', 'ending', 'background', 'prop', 'effect', 'bubble'].includes(
          entry.kind,
        ),
    )
    if (['cover', 'ending'].includes(entry.kind)) {
      check(size(entry.width))
      validatePage(entry.page)
    } else panel(entry.panel)
  }
  book.id = uid()
  return compact(book)
}

export function download(blob, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
