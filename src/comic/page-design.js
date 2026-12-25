import { makeCover, useTemplate, pageTemplate } from './covers.js'
import { b, popup } from './ui.js'
import { drawPage } from './render.js'
import { drawingData, prepareDrawing } from './drawing.js'
import { uid } from './model.js'

export function saveTemplate(s, api) {
  const dialog = popup(
    '페이지 템플릿 저장',
    `<p>현재 페이지의 컷 구성과 그림, 글자, 배경을 모두 보관합니다.</p>
 <div class="toon-fields"><select aria-label="템플릿 분류"><option value="cover">표지</option><option value="ending">마무리</option></select>
 <input placeholder="템플릿 이름" maxlength="60"></div>${b('keep', '저장', 'Save', 'primary')}`,
  )
  const kind = dialog.querySelector('select'),
    name = dialog.querySelector('input')
  if (s.index && s.index === s.book.pages.length - 1) kind.value = 'ending'
  name.value = s.book.title + ' ' + (kind.value === 'cover' ? '표지' : '마무리')
  dialog.querySelector('[data-cmd=keep]').onclick = () => {
    if (!name.value.trim()) {
      name.focus()
      return
    }
    s.book.shelf.unshift(pageTemplate(s.book, s.page, kind.value, name.value.trim()))
    dialog.close()
    api.commit()
    api.note('페이지를 보관함에 저장했어요.')
  }
}

export function designPage(s, api, kind, selected) {
  const { book } = s
  const cover = kind === 'cover',
    label = cover ? '표지' : '마무리'
  const templates = book.shelf.filter((e) => e.kind === kind)
  const characters = book.shelf.filter((e) => e.kind === 'actor')
  const drawings = api.session.drawings
  const library = drawings.list()
  const cache = new Map()
  const panels = book.pages.flatMap((page, i) =>
    page.panels.map((p, j) => ({ panel: p, name: i + 1 + '장 · ' + (j + 1) + '컷' })),
  )
  const dialog = popup(
    label + ' 만들기',
    `<div class="toon-design"><div class="toon-proof"><canvas aria-label="페이지 미리보기"></canvas></div>
 <form class="toon-form">
 <label>내 템플릿<select name="template"><option value="">새로 구성</option></select></label>
 <label>가져올 컷<select name="source"><option value="">빈 페이지</option></select></label>
 <label>내 그림<select name="art"><option value="">선택 안 함</option></select></label>
 <label hidden>그림 배치<select name="placement"><option value="fit">글자 사이에 맞추기</option><option value="fill">배경으로 꽉 채우기 · 가장자리 잘림</option></select></label>
 <label>주인공<select name="hero"><option value="">지정하지 않음</option></select></label>
 <label>제목<input name="headline" maxlength="100"></label>
 <label>${cover ? '회차 · 부제' : '다음 화 예고'}<input name="subline" maxlength="100"></label>
 <label>작가 · 계정<input name="credit" maxlength="80"></label>
 <p>추가한 뒤 그림과 글자를 개별 편집하고 내 템플릿으로 저장할 수 있어요.</p>
 <button type="submit" class="primary">${label} 추가</button>
 </form></div>`,
    true,
  )
  const form = dialog.querySelector('form')
  const { template, source, art, placement, hero, headline, subline, credit } = form.elements
  const submit = form.querySelector('button')
  const hint = form.querySelector('p')
  const message = hint.textContent
  for (const [i, entry] of library.entries()) art.add(new Option(entry.name, i))
  for (const [i, entry] of templates.entries()) template.add(new Option(entry.name, i))
  for (const [i, entry] of panels.entries()) source.add(new Option(entry.name, i))
  for (const [i, entry] of characters.entries()) hero.add(new Option(entry.name, i))
  if (selected) template.value = String(templates.indexOf(selected))
  headline.value = cover ? book.title : ''
  let page
  function update() {
    const entry = templates[template.value]
    source.parentElement.hidden = hero.parentElement.hidden = art.parentElement.hidden = !!entry
    placement.parentElement.hidden = !!entry || !art.value
    const drawing = !entry && cache.get(art.value)
    const slots = new Set(entry?.page.panels.flatMap((p) => p.items.map((i) => i.slot)))
    const fields = {}
    for (const input of [headline, subline, credit]) {
      input.parentElement.hidden = !!entry && !slots.has(input.name)
      fields[input.name] = input.value
    }
    page = entry
      ? useTemplate(book, entry, fields, api.ctx)
      : makeCover(book, kind, api.ctx, {
          fields,
          art: drawing,
          placement: placement.value,
          source: panels[source.value]?.panel,
          character: characters[hero.value]?.panel.items[0],
        })
    const images = drawing ? new Map(api.images).set(drawing.id, drawing.prepared) : api.images
    drawPage(
      dialog.querySelector('canvas'),
      { ...book, pages: [page], numbers: false },
      0,
      images,
      Math.min(620 / book.width, 800 / page.height),
    )
  }
  function templateChanged() {
    const items = templates[template.value]?.page.panels.flatMap((p) => p.items) ?? []
    for (const input of [headline, subline, credit]) {
      input.value =
        items.find((i) => i.slot === input.name)?.text ?? (input === headline && cover ? book.title : '')
    }
    update()
  }
  template.onchange = templateChanged
  art.onchange = async () => {
    const key = art.value
    submit.disabled = false
    hint.textContent = message
    if (!key || cache.has(key)) return update()
    submit.disabled = true
    hint.textContent = '그림을 불러오는 중…'
    try {
      const { id } = library[key]
      if (!drawings.isLoaded(id) && !(await api.session.ensureDrawing(id))) throw Error()
      const data = drawingData(id === drawings.id() ? api.state.doc : drawings.get(id))
      const prepared = await prepareDrawing(data)
      if (!dialog.open || art.value !== key) return
      const asset = uid()
      cache.set(key, { doc: prepared.doc, id: asset, data, prepared })
      hint.textContent = message
      update()
    } catch {
      if (art.value === key) {
        art.value = ''
        update()
        hint.textContent = '그림을 열지 못했어요. 다른 그림을 선택해 주세요.'
      }
    } finally {
      if (art.value === key || !art.value) submit.disabled = false
    }
  }
  form.oninput = update
  form.onsubmit = (e) => {
    e.preventDefault()
    if (submit.disabled) return
    const drawing = !template.value && cache.get(art.value)
    if (drawing) {
      book.assets[drawing.id] = drawing.data
      api.images.set(drawing.id, drawing.prepared)
    }
    const at = cover ? 0 : book.pages.length
    book.pages.splice(at, 0, page)
    dialog.close()
    api.navigate(at)
    api.commit()
  }
  templateChanged()
}
