import { bindSize, readSize, sizeFields } from '../ui/size.js'
import { icon } from '../ui/icons.js'
import { project } from '../scene/model.js'
import { createAnimation, readAnimation } from './model.js'
import { bounce } from './sample.js'

// Keep a small listing separate from the editable data so opening the gallery
// never loads every soundtrack, photo and vector drawing into memory.
async function transaction(mode, run) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('hydraw-animation', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('titles')
      request.result.createObjectStore('projects')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['titles', 'projects'], mode)
      tx.onabort = () => reject(tx.error)
      const result = run(tx.objectStore('titles'), tx.objectStore('projects'))
      tx.oncomplete = () => resolve(result?.result)
    })
  } finally {
    db.close()
  }
}

export function saveAnimation(movie, revision) {
  const { name, docId } = movie.base
  const next = crypto.randomUUID()
  return transaction('readwrite', (titles, projects) => {
    const current = titles.get(docId)
    current.onsuccess = () => {
      if (current.result?.revision !== revision) return titles.transaction.abort()
      titles.put(
        { docId, name, revision: next, modified: Date.now(), count: movie.count, fps: movie.fps },
        docId,
      )
      projects.put(movie, docId)
    }
  }).then(() => next)
}

export function downloadAnimation(movie) {
  const link = document.createElement('a')
  link.download = movie.base.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') + '.hydraw-anim'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(movie)], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function animationLibrary({ modal, dialog, state }, start, size) {
  dialog(
    '애니메이션 만들기',
    `<div class="animation-library stack">
    <p class="small">한 장씩 그리거나 레이어에 움직임을 더하세요. 원래 그림은 그대로 남아요.</p>
    <div class="animation-choices">
      <button class="primary" id="animateDrawing">${icon('Film', 17)}현재 그림으로 시작</button>
      <button class="soft" id="animationSample">${icon('Play', 17)}통통 튀는 공 예제</button>
    </div>
    <details ${size ? 'open' : ''}><summary>빈 애니메이션 만들기</summary>
      ${sizeFields(size ?? state.doc)}
      <button class="soft" id="animationBlank">${icon('FilePlus2', 17)}빈 캔버스로 시작</button>
    </details>
    <div class="line"><h3>내 애니메이션</h3>
      <button class="soft" id="animationImport">${icon('FolderOpen', 16)}파일 열기</button>
      <input type="file" hidden accept=".hydraw-anim" id="animationFile">
    </div>
    <p class="small">브라우저에 자동 저장됩니다. 다른 기기로 옮길 때는 .hydraw-anim 파일을 저장하세요.</p>
    <div role="alert"></div><div class="animation-list stack">목록을 불러오는 중…</div>
  </div>`,
  )
  const root = modal.querySelector('.animation-library')
  const find = (q) => root.querySelector(q)
  const error = (message) => (find('[role=alert]').textContent = message)
  const ready = () => root.isConnected && modal.open
  const open = (movie, revision) => {
    if (!ready()) return
    modal.close()
    start(movie, revision)
  }
  find('#animateDrawing').onclick = () => open(createAnimation(state.doc))
  find('#animationSample').onclick = () => open(bounce())
  const blank = find('#animationBlank')
  bindSize(modal, () => {})
  blank.onclick = () => {
    const size = readSize(modal)
    if (size) open(createAnimation(project(undefined, size)))
    else error('캔버스 크기를 확인하세요.')
  }
  const file = find('#animationFile')
  find('#animationImport').onclick = () => file.click()
  file.onchange = async () => {
    const f = file.files[0]
    file.value = ''
    if (!f) return
    try {
      const movie = readAnimation(JSON.parse(await f.text()))
      movie.base.docId = crypto.randomUUID()
      open(movie)
    } catch {
      error('파일을 열 수 없어요. .hydraw-anim 파일을 확인해 주세요.')
    }
  }
  const list = find('.animation-list')
  transaction('readonly', (titles) => titles.getAll())
    .then((entries) => {
      list.textContent = entries.length ? '' : '아직 저장된 애니메이션이 없어요.'
      for (const { docId, name, modified, count, fps, revision } of entries.sort(
        (a, b) => b.modified - a.modified,
      )) {
        const row = document.createElement('div')
        row.className = 'row'
        row.innerHTML = `<button class="grow"><span></span><small></small></button>
        <button class="danger" aria-label="애니메이션 삭제">${icon('Trash2', 16)}</button>`
        row.querySelector('span').textContent = name
        row.querySelector('small').textContent =
          count + '장 · ' + fps + ' fps · ' + new Date(modified).toLocaleDateString('ko-KR')
        row.firstElementChild.onclick = async () => {
          try {
            const data = await transaction('readonly', (_, projects) => projects.get(docId))
            open(readAnimation(data), revision)
          } catch {
            error('작품을 열 수 없어요. 목록을 다시 열어 주세요.')
          }
        }
        row.lastElementChild.onclick = async () => {
          if (!confirm('‘' + name + '’ 애니메이션을 삭제할까요? 삭제하면 되돌릴 수 없어요.')) return
          try {
            await transaction('readwrite', (titles, projects) => {
              const request = titles.get(docId)
              request.onsuccess = () => {
                if (request.result?.revision !== revision) return titles.transaction.abort()
                titles.delete(docId)
                projects.delete(docId)
              }
            })
            row.remove()
            if (!list.children.length) list.textContent = '아직 저장된 애니메이션이 없어요.'
          } catch {
            error('작품을 삭제할 수 없어요. 목록을 다시 열어 주세요.')
          }
        }
        list.append(row)
      }
    })
    .catch(() => {
      list.textContent = '브라우저 저장 공간을 열지 못했어요. 작업 후 파일로 저장하세요.'
    })
}
