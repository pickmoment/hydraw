import { b, popup, itemLabel } from './ui.js'
import { clonePanel, resizeItem, uid } from './model.js'
import { decode, paintItem, drawPage } from './render.js'
import { putDrawing, editDrawing, fitDrawing } from './drawing.js'
import { openProject } from '../storage/project.js'
import { download } from './store.js'

export function placePanel(target, source, replace) {
  const copy = clonePanel(source)
  const scale = Math.min(target.w / copy.w, target.h / copy.h)
  for (const item of copy.items) {
    item.x = (item.x - copy.w / 2) * scale + target.w / 2
    item.y = (item.y - copy.h / 2) * scale + target.h / 2
    resizeItem(item, scale)
  }
  if (replace) {
    target.items = []
    target.notes = copy.notes
  }
  target.items.push(...copy.items)
  if (replace || copy.background) target.background = copy.background
  return copy.items
}

const kinds = {
  actor: '캐릭터',
  scene: '장면',
  background: '배경',
  prop: '소품',
  effect: '효과',
  bubble: '말풍선',
  cover: '표지',
  ending: '마무리',
}
export function storeEntry(s, api, initial) {
  const individual = initial !== 'scene'
  const actor = initial === 'actor'
  const options =
    actor || !individual
      ? ''
      : `<select aria-label="보관 분류">${['prop', 'background', 'effect', 'bubble'].map((key) => '<option value="' + key + '" ' + (key === initial ? 'selected' : '') + '>' + kinds[key] + '</option>').join('')}</select>`
  const el = popup(
    actor ? '캐릭터 보관' : individual ? '요소 보관' : '장면 보관',
    `<p>작품 보관함에 복사합니다. 대본에서 캐릭터와 배경, 장면 이름을 사용할 수 있어요.</p>${options}<div class="toon-row"><input placeholder="이름" maxlength="40">${b('confirm', '보관', null, 'primary')}</div>`,
  )
  const input = el.querySelector('input')
  input.value = individual ? itemLabel(s.item) : '장면 ' + (s.book.shelf.length + 1)
  input.select()
  const save = () => {
    const name = input.value.trim()
    if (!name) return
    const panel = clonePanel(
      individual ? { ...s.panel, items: [s.item], background: undefined } : s.panel,
    )
    if (actor) {
      panel.items[0].name = name
      s.item.name = name
    }
    const kind = el.querySelector('select')?.value ?? initial
    s.book.shelf.unshift({ kind, name, panel })
    el.close()
    api.commit()
  }
  el.querySelector('[data-cmd=confirm]').onclick = save
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) save()
  }
}

export function shelfPreview(entry, api) {
  const c = document.createElement('canvas')
  const { panel, page } = entry
  if (page)
    return drawPage(
      c,
      { width: entry.width, pages: [page] },
      0,
      api.images,
      Math.min(160 / entry.width, 160 / page.height),
    )
  const i = panel.items[0]
  if (entry.kind === 'scene' || !i)
    return drawPage(
      c,
      {
        width: panel.w,
        pages: [
          {
            height: panel.h,
            paper: '#ffffff',
            border: 0,
            radius: 0,
            panels: [{ ...panel, x: 0, y: 0 }],
          },
        ],
      },
      0,
      api.images,
      Math.min(160 / panel.w, 160 / panel.h),
    )
  const scale = Math.min(144 / i.w, 144 / i.h)
  c.width = 160
  c.height = 160
  const ctx = c.getContext('2d')
  ctx.translate((160 - i.w * scale) / 2, (160 - i.h * scale) / 2)
  ctx.scale(scale, scale)
  paintItem(ctx, { ...i, x: 0, y: 0 }, api.images)
  return c
}

function reuse(entry, s, api) {
  if (entry.page) {
    api.pageTemplate(entry)
    return
  }
  const added = placePanel(s.panel, entry.panel, entry.kind === 'scene')
  if (entry.kind === 'background' && added.length) {
    const i = added[0]
    s.panel.items.pop()
    s.panel.items.unshift(i)
    Object.assign(i, fitDrawing(s.panel, i.w, i.h, 'background'))
  }
  api.select(entry.kind === 'scene' ? null : added[0], true)
  api.commit()
}

export function openShelf(s, api) {
  const { shelf } = s.book
  const el = popup(
    '작품 보관함',
    `<p>캐릭터는 선택한 컷에 추가됩니다. 장면은 현재 컷을 교체하며 실행 취소할 수 있어요.</p>
 <div class="toon-row"><input type="search" aria-label="보관함 검색" placeholder="이름 검색"><select aria-label="보관함 분류"><option value="">전체</option>${Object.entries(
   kinds,
 )
   .map(([k, v]) => '<option value="' + k + '">' + v + '</option>')
   .join('')}</select></div>
 <div class="toon-list">${shelf.map((entry, i) => `<div class="toon-row">${b('use:' + i, kinds[entry.kind] + ' · ' + entry.name)}${b('forget:' + i, '보관함에서 삭제', 'Trash2', 'toon-icon')}</div>`).join('') || '<p>캐릭터나 그림을 선택해 보관하거나 컷 설정에서 장면을 보관해 보세요.</p>'}</div>`,
  )
  const search = el.querySelector('input'),
    filter = el.querySelector('select')
  const rows = Array.from(el.querySelectorAll('.toon-list .toon-row'))
  rows.forEach((row, i) => row.firstElementChild.prepend(shelfPreview(shelf[i], api)))
  search.oninput = filter.onchange = () =>
    rows.forEach((row, i) => {
      row.hidden =
        !!(filter.value && filter.value !== shelf[i].kind) ||
        !shelf[i].name.toLowerCase().includes(search.value.toLowerCase().trim())
    })
  if (api.db) {
    const sources = document.createElement('div')
    el.append(sources)
    api.db
      .list()
      .then((books) => {
        const others = books.filter((book) => book.id !== s.book.id)
        if (!others.length) return
        sources.innerHTML =
          '<h3>다른 작품에서 보관함 가져오기</h3><select aria-label="다른 작품"></select>' +
          b('bring', '가져오기', 'Download', 'soft') +
          '<p role="status"></p>'
        const menu = sources.querySelector('select')
        for (const book of others) menu.add(new Option(book.title || '제목 없음', book.id))
        const button = sources.querySelector('button')
        const message = sources.querySelector('[role=status]')
        button.onclick = async () => {
          button.disabled = true
          try {
            const source = await api.db.read(menu.value)
            if (!source.shelf.length) {
              message.textContent = '이 작품에는 보관한 항목이 없어요.'
              return
            }
            const assets = new Map()
            for (const entry of source.shelf)
              for (const item of (entry.page?.panels ?? [entry.panel]).flatMap((p) => p.items)) {
                if (!['image', 'drawing'].includes(item.type)) continue
                if (!assets.has(item.asset)) {
                  const src = source.assets[item.asset]
                  assets.set(item.asset, { id: uid(), src, img: await decode(src) })
                }
                item.asset = assets.get(item.asset).id
              }
            if (!el.open) return
            for (const { id, src, img } of assets.values()) {
              s.book.assets[id] = src
              api.images.set(id, img)
            }
            shelf.unshift(...source.shelf)
            api.commit()
            el.close()
            openShelf(s, api)
          } catch {
            message.textContent = '보관함을 가져오지 못했어요.'
          } finally {
            button.disabled = false
          }
        }
      })
      .catch(() => {
        sources.textContent = '다른 작품을 불러오지 못했어요.'
      })
  }
  el.onclick = (e) => {
    const [cmd, i] = e.target.closest('[data-cmd]')?.dataset.cmd.split(':') ?? []
    if (cmd === 'use') {
      el.close()
      return reuse(shelf[i], s, api)
    } else if (cmd === 'forget') shelf.splice(i, 1)
    else return
    el.close()
    api.commit()
  }
}

export function transparentPng(s, api) {
  const i = s.item
  const canvas = document.createElement('canvas')
  const scale = Math.min(4, 2048 / Math.max(i.w, i.h))
  canvas.width = Math.ceil(i.w * scale)
  canvas.height = Math.ceil(i.h * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  paintItem(ctx, { ...i, x: 0, y: 0, transparent: true }, api.images)
  canvas.toBlob((blob) => {
    if (blob) download(blob, itemLabel(i) + '.png')
  })
}

export function chooseSource(s, api, session, state, role, sample) {
  const saved = s.book.shelf.filter((e) => e.kind === role)
  const title = { actor: '캐릭터', background: '배경', art: '컷 그림' }[role]
  const el = popup(
    title + ' 만들기',
    `<p>Hydraw에서 직접 그리거나 저장한 그림을 편집 가능한 사본으로 넣으세요.</p>
   <div class="toon-sources">${b('draw', '직접 그리기', 'PenTool', 'primary')}${b('mine', '내 그림 불러오기', 'Images', 'soft')}${b('addSolid', '입체 모형', 'Box', 'soft')}${b('addFigure', '인체 모형', 'PersonStanding', 'soft')}${b('parts', '내 부품', 'PencilRuler', 'soft')}</div>
   ${saved.length ? '<h3>내 ' + title + '</h3><div class="toon-list">' + saved.map((e, i) => b('reuse:' + i, e.name)).join('') + '</div>' : ''}
   ${sample ? b('sample', '예제 ' + title + ' 사용', role === 'actor' ? 'Cat' : 'Mountain') : ''}`,
  )
  el.querySelectorAll('[data-cmd^="reuse:"]').forEach((btn, i) =>
    btn.prepend(shelfPreview(saved[i], api)),
  )
  el.onclick = (e) => {
    const [cmd, index] = e.target.closest('[data-cmd]')?.dataset.cmd.split(':') ?? []
    if (!cmd || cmd === 'dismiss') return
    el.close()
    if (cmd === 'sample') return sample()
    if (cmd === 'mine') return insertDrawing(s, api, session, state, role)
    if (cmd === 'reuse') return reuse(saved[index], s, api)
    editDrawing(s, api, role, cmd)
  }
}

export function insertDrawing(s, api, session, state, role = 'art') {
  const { drawings } = session,
    list = drawings.list()
  const el = popup(
    '그림 넣기',
    `<p>Hydraw 그림은 레이어와 밑그림을 유지합니다. 작업용 사진과 이전 편집 기록은 제외됩니다.</p>
 <label>Hydraw 파일 또는 사진<input type="file" accept=".hydraw,image/png,image/jpeg,image/webp"></label>
 <h3>내 Hydraw 그림</h3><label><input type="checkbox" ${role === 'background' ? '' : 'checked'}> 배경 투명하게</label>
 <div class="toon-list">${list.map(({ name }, i) => b('art:' + i, name, 'Images')).join('')}</div><p role="status"></p>`,
  )
  const file = el.querySelector('input[type=file]')
  let busy = false
  async function insert(load, name) {
    if (busy) return
    busy = true
    el.querySelector('[role=status]').textContent = '그림을 불러오는 중…'
    try {
      const src = await load()
      if (!el.open) return
      if (typeof src !== 'string') {
        await putDrawing(s, api, src, role, el.querySelector('[type=checkbox]').checked)
        el.close()
        return
      }
      const img = await decode(src)
      if (!el.open) return
      const asset = uid(),
        p = s.panel
      const item = {
        id: uid(),
        type: 'image',
        asset,
        name,
        role,
        ...fitDrawing(p, img.width, img.height, role),
      }
      api.images.set(asset, img)
      s.book.assets[asset] = src
      if (role === 'background') p.items.unshift(item)
      else p.items.push(item)
      el.close()
      api.select(item)
      api.commit()
    } catch {
      el.querySelector('[role=status]').textContent = '그림을 불러오지 못했어요. 파일을 확인해 주세요.'
    } finally {
      busy = false
    }
  }
  file.onchange = () => {
    const f = file.files[0]
    if (!f) return
    insert(async () => {
      if (f.name.toLowerCase().endsWith('.hydraw')) return openProject(JSON.parse(await f.text())).get()
      const img = await createImageBitmap(f)
      const scale = Math.min(1, 4096 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * scale))
      c.height = Math.max(1, Math.round(img.height * scale))
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      img.close()
      return c.toDataURL()
    }, f.name)
  }
  el.onclick = (e) => {
    const button = e.target.closest('[data-cmd^="art:"]')
    if (!button) return
    const { id, name } = list[button.dataset.cmd.split(':')[1]]
    insert(async () => {
      if (!drawings.isLoaded(id) && !(await session.ensureDrawing(id))) throw Error()
      return id === drawings.id() ? state.doc : drawings.get(id)
    }, name)
  }
}
