import { templates } from '../artwork/index.js'
import { project, render } from '../scene/index.js'
import { layerVisible } from '../scene/hierarchy.js'
import { escape as esc } from '../shared/escape.js'
import { btn } from './dom.js'
import { icon } from './icons.js'
import { bindSize, sizeFields } from './size.js'
import { bindSketches, sketchGallery } from './sketches.js'

const drawingNames = new Intl.Collator('ko-KR', { numeric: true })
const modifiedDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })
const byModifiedDate = (a, b) => (b.modified || 0) - (a.modified || 0)

export function createDrawingLibrary({ state, modal, session, dialog }) {
  const { drawings } = session
  let previews
  let searchText = ''
  let sortBy = 'added'

  function disconnectPreviews() {
    previews?.disconnect()
    previews = undefined
  }

  function renderPreview(doc, canvas) {
    const s = Math.min(192 / doc.width, 144 / doc.height)
    render(doc, canvas, { s })
    if (doc.layers.some((layer) => layer.items.length)) return
    const ctx = canvas.getContext('2d')
    ctx.save()
    ctx.scale(s, s)
    ctx.strokeStyle = '#2977a2'
    ctx.lineWidth = 1.6 / s
    for (const layer of doc.layers.filter(layerVisible))
      for (const d of layer.dividers ?? []) ctx.stroke(new Path2D(d))
    ctx.restore()
  }

  function watchPreviews(container) {
    disconnectPreviews()
    const visible = new WeakSet()
    const pending = new WeakSet()
    const current = (canvas, observer) =>
      observer === previews && canvas.isConnected && modal.open && visible.has(canvas)

    async function loadPreview(canvas, observer) {
      const id = decodeURIComponent(canvas.dataset.drawing)
      let doc
      try {
        if (drawings.isLoaded(id) || (await session.ensureDrawing(id))) {
          if (!current(canvas, observer)) return
          doc = drawings.get(id)
          if (doc) renderPreview(doc, canvas)
        }
      } catch {
        doc = undefined
      } finally {
        pending.delete(canvas)
      }
      if (!current(canvas, observer)) return
      observer.unobserve(canvas)
      if (!doc) {
        canvas.hidden = true
        canvas.parentElement.title = '미리보기를 불러오지 못했어요.'
        canvas.insertAdjacentHTML('afterend', icon('TriangleAlert', 16))
      }
    }

    previews = new IntersectionObserver(
      (entries, observer) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) {
            visible.delete(target)
            continue
          }
          visible.add(target)
          if (pending.has(target) || !current(target, observer)) continue
          pending.add(target)
          void loadPreview(target, observer)
        }
      },
      { root: modal },
    )
    container.querySelectorAll('canvas[data-drawing]').forEach((canvas) => previews.observe(canvas))
  }
  const drawingPreview = (key) =>
    `<span class="drawing-preview"><canvas data-drawing="${key}" aria-hidden="true"></canvas></span>`

  function drawingList() {
    dialog(
      '그림 목록',
      `<div class="drawing-library-content stack"><div class="drawing-library-actions">
        <div class="row drawing-actions">
          <button class="primary" data-action="gallery">${icon('FilePlus2', 16)}새 그림</button>
          <button class="soft" data-action="newSvg">${icon('FileCode2', 16)}SVG로 새 그림</button>
          <button class="soft" data-action="load">${icon('FolderOpen', 16)}프로젝트 열기</button>
        </div>
        <div class="row drawing-actions">
          <button data-action="libraryBackup">${icon('Download', 16)}목록 백업</button>
          <button data-action="libraryRestore">${icon('Upload', 16)}백업 복원</button>
            ${session.recoveryBackup ? `<button data-action="saveRecovery">${icon('HardDrive', 16)}복구 데이터</button>` : ''}
        </div>
      </div>
      <div class="drawing-filters">
        <input type="search" aria-label="그림 이름 검색" placeholder="그림 이름 검색" value="${esc(searchText)}">
        <select aria-label="그림 정렬">
          <option value="added">최근 추가순</option>
          <option value="modified">최근 수정순</option>
          <option value="name">이름순</option>
        </select>
      </div>
      <p class="small drawing-empty" role="status" hidden></p>
      <ul class="drawing-list"></ul></div>`,
    )
    const list = modal.querySelector('.drawing-list')
    const empty = modal.querySelector('.drawing-empty')
    const search = modal.querySelector('input[type="search"]')
    const sorting = modal.querySelector('select')
    const renderList = () => {
      const query = searchText.trim().normalize().toLocaleLowerCase('ko-KR')
      const matches = drawings
        .list()
        .filter(({ name }) => name.normalize().toLocaleLowerCase('ko-KR').includes(query))
      if (sortBy === 'name') matches.sort((a, b) => drawingNames.compare(a.name, b.name))
      if (sortBy === 'modified') matches.sort(byModifiedDate)
      empty.hidden = matches.length > 0
      empty.textContent = query ? '검색 결과가 없어요.' : '저장된 그림이 없어요.'
      list.innerHTML = matches
        .map(({ id, name, width, height, modified }) => {
          const key = encodeURIComponent(id)
          const active = id === drawings.id()
          const label = esc(name)
          const date = new Date(modified)
          const time =
            modified > 0 && Number.isFinite(date.getTime())
              ? `<time title="마지막 수정" datetime="${date.toISOString()}">${modifiedDate.format(date)}</time>`
              : '수정 날짜 없음'
          return `<li>
            <button class="drawing-open" data-action="drawingOpen:${key}" title="${label}" ${active ? 'aria-current="true"' : ''}>
              ${drawingPreview(key)}
              <span class="drawing-info">
                <strong>${label}</strong>
                <small>${width} × ${height} px${active ? ' <span class="drawing-current">현재 그림</span>' : ''}</small>
                <small class="drawing-modified">${time}</small>
              </span>
            </button>
            <div class="drawing-row-actions">
              ${btn('drawingDuplicate:' + key, 'Copy', '복제 · ' + label, '', 16)}
              ${btn('drawingRename:' + key, 'Pencil', '이름 변경 · ' + label, '', 16)}
              ${btn('drawingDelete:' + key, 'Trash2', '삭제 · ' + label, 'danger', 16)}
            </div>
          </li>`
        })
        .join('')
      watchPreviews(list)
    }
    sorting.value = sortBy
    search.oninput = () => {
      searchText = search.value
      renderList()
    }
    sorting.onchange = () => {
      sortBy = sorting.value
      renderList()
    }
    renderList()
  }

  function gallery(mode) {
    if (mode === 'insert') {
      dialog('밑그림 템플릿 추가', sketchGallery(true))
      bindSketches(modal, state.doc)
      return
    }
    if (mode === 'templates') {
      dialog(
        '도안으로 새 그림',
        `<div class="stack"><div class="gallery-size stack">${sizeFields()}</div>${sketchGallery()}</div>`,
      )
      bindSize(modal, bindSketches(modal))
      return
    }
    const recent = drawings.list().sort(byModifiedDate).slice(0, 3)
    dialog(
      '새 그림 시작하기',
      `<div class="gallery-layout">
        <div class="gallery-main">
          <div class="gallery-size stack">${sizeFields()}</div>
          <div class="gallery gallery-start">
            <button data-action="new:0"><canvas aria-hidden="true"></canvas>빈 캔버스</button>
            <button data-action="newSvg:gallery">${icon('FileCode2', 18)}SVG로 새 그림</button>
            <button data-action="load">${icon('FolderOpen', 18)}프로젝트 열기</button>
          </div>
        </div>
        <section aria-labelledby="gallery-templates">
          <h3 id="gallery-templates">예제 그림</h3>
          <div class="gallery gallery-art">${templates.map((t, i) => `<button data-action="new:${i + 1}"><span class="size-preview"><canvas aria-hidden="true"></canvas></span><span class="gallery-label">${esc(t.name)}</span></button>`).join('')}</div>
        </section>
        <aside class="gallery-recent" aria-labelledby="gallery-recent-title">
          <div class="line"><h3 id="gallery-recent-title">최근 그림</h3><button class="gallery-view-all" data-action="drawingList">모두 보기${icon('ChevronRight', 14)}</button></div>
          <ul class="recent-drawings">${recent
            .map(({ id, name, width, height }) => {
              const key = encodeURIComponent(id)
              const label = esc(name)
              const active = id === drawings.id()
              return `<li><button data-action="drawingOpen:${key}" title="${label}" ${active ? 'aria-current="true"' : ''}>
              ${drawingPreview(key)}
              <span class="drawing-info"><strong>${label}</strong><small>${active ? '현재 그림' : `${width} × ${height} px`}</small></span>
              ${icon('ChevronRight', 15)}
            </button></li>`
            })
            .join('')}</ul>
          <button class="soft gallery-save" data-action="save">${icon('Save', 16)}Hydraw 파일 저장</button>
        </aside>
      </div>`,
    )
    const canvases = modal.querySelectorAll('.gallery canvas')
    bindSize(modal, (size) => {
      canvases.forEach((c, i) => {
        render(project(templates[i - 1], size), c, {
          s: Math.min(384 / size.width, 240 / size.height),
        })
      })
    })
    watchPreviews(modal.querySelector('.recent-drawings'))
  }

  return { gallery, drawingList, disconnectPreviews }
}
