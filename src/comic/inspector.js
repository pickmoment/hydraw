import { b, field, itemLabel, labels } from './ui.js'
import { artControls } from './art.js'
import { drawingFields } from './drawing.js'
import { fitSpeech, speechControls } from './speech.js'
import { escape as esc } from '../shared/escape.js'
import { reflow, resizeItem, tail } from './model.js'

const layerIcons = {
  actor: 'Cat',
  bubble: 'MessageCircle',
  sound: 'Type',
  effect: 'WandSparkles',
  drawing: 'PencilRuler',
  image: 'Images',
  stroke: 'PenTool',
}

export function inspectView(host, s, api) {
  const { book, page, panel, item, pi, tool } = s
  const actors = panel.items.filter((i) => ['actor', 'image', 'drawing'].includes(i.type))
  const section = document.createElement('div')
  const maxMargin = Math.min(140, Math.floor(Math.min(book.width, page.height) * 0.12))
  const maxGap = Math.min(120, Math.floor(Math.min(book.width, page.height) * 0.08))
  const layout = `<div class="toon-row"><strong>컷 구성</strong><small>${pi + 1} / ${page.panels.length}</small></div>
 <div class="toon-layout">${[1, 2, 3, 4, 6].map((n) => b('layout:' + n, n + '컷', null, page.panels.length === n ? 'active' : '')).join('')}</div>`
  const frame = `${layout}
 <p>컷 편집에서 가로·세로·대각선으로 선을 그어 나누세요. 컷 사이를 끌어 경계를 옮길 수 있어요.</p>
 <div class="toon-row">${b('outline', '자유형 컷', 'Pencil')}${b('rectangle', '사각형 복원', null, '', !panel.shape)}</div>
 <div class="toon-fields">${field('margin', '바깥 여백', page.margin, 0, maxMargin)}${field('gutter', '컷 간격', page.gutter, 0, maxGap)}${field('border', '선 굵기', page.border, 0, 50)}${field('radius', '모서리', page.radius, 0, 300)}${field('ink', '테두리', page.ink)}${field('paper', '종이', page.paper)}
 ${book.mode === 'scroll' ? field('height', '장면 높이', page.height, 320, 4096) + field('gap', '다음 여백', page.gap, 0, 4096) : ''}</div>
 <div class="toon-row">${b('priorFrame', '앞 컷과 교환', 'ArrowLeft', '', !pi)}${b('laterFrame', '뒤 컷과 교환', 'ArrowRight', '', pi === page.panels.length - 1)}</div>
 <div class="toon-row">${b('copyFrame', '컷 복사', 'Copy')}${b('pasteFrame', '컷 붙여넣기', null, '', !s.clip)}</div>
 ${b('storeScene', '장면 보관', 'Library', 'soft')}`
  let content =
    tool === 'frames'
      ? frame
      : `${layout}
  <p>그릴 컷을 선택하고 펜이나 밑그림을 누르세요. 다 그리면 ‘만화에 적용’을 눌러 컷에 넣으세요.</p>`
  if (tool === 'outline')
    content =
      '<strong>자유형 컷</strong><p>현재 컷 안에서 원하는 윤곽을 한 번에 그리세요. 시작점과 끝점은 자동으로 연결됩니다.</p>' +
      b('frames', '컷 편집으로 돌아가기', 'ArrowLeft')
  if (tool === 'pen' || tool === 'erase')
    content = `<strong>빠른 스케치</strong><div class="toon-row">${b('pen', '펜', 'PenTool', tool === 'pen' ? 'active' : '')}${b('erase', '획 지우개', 'Eraser', tool === 'erase' ? 'active' : '')}</div><p>컷 위에 바로 그리는 스케치예요. 레이어를 사용하려면 도구 모음에서 펜을 선택하세요.</p><div class="toon-fields">${field('color', '펜 색상', s.pen.color)}${field('weight', '굵기', s.pen.weight, 1, 100)}</div>`
  if (tool === 'background')
    content = `<strong>컷 배경</strong><div class="toon-control"></div><div class="toon-row">${b('allBg', '전체 컷에 적용', 'Layers')}${b('noBg', '배경 삭제', 'Trash2')}</div>`
  if (item) {
    content = `<div class="toon-row"><strong>${labels[item.type]}</strong>${b('copy', '복제', 'Copy')}${b('remove', '삭제', 'Trash2')}</div>
  <div class="toon-control"></div>
  ${item.type === 'bubble' ? `<label>꼬리 연결<select data-key="target"><option value="">직접 이동</option>${actors.map((a, i) => `<option value="${esc(a.id)}" ${a.id === item.target ? 'selected' : ''}>${i + 1} · ${esc(itemLabel(a))}</option>`).join('')}</select></label>` : ''}
  <div class="toon-fields">
  ${field('w', '너비', item.w, 1, 8192)}${field('opacity', '불투명도 %', (item.opacity ?? 1) * 100, 0, 100)}
  ${item.type === 'image' ? field('blur', '흐림', item.blur ?? 0, 0, 32) : ''}
  ${field('overflow', '컷 밖 표시', !!item.overflow)}${item.text == null ? field('flip', '좌우 반전', !!item.flip) : ''}
  </div><div class="toon-row">${b('up', '맨 앞으로', 'BringToFront')}${b('down', '맨 뒤로', 'SendToBack')}</div>
  ${['actor', 'image', 'drawing'].includes(item.type) ? '<div class="toon-row">' + b('storeActor', '캐릭터 보관', 'Library', 'soft') + b('png', '투명 PNG', 'Download') + '</div>' : ''}
  ${b('storeItem', '보관함에 저장', 'Library', 'soft')}
  ${item.type === 'bubble' ? b('allFont', '모든 대사에 글자 스타일 적용', 'Type', 'soft') : ''}`
  }
  const oldScroll = host.scrollTop
  section.innerHTML = content
  if (panel.notes?.length) {
    const notes = document.createElement('details')
    notes.open = true
    notes.className = 'toon-common'
    notes.innerHTML = '<summary>대본 메모 · 편집할 때만 표시</summary>'
    const text = document.createElement('p')
    text.textContent = panel.notes.join(' / ')
    notes.append(text)
    section.prepend(notes)
  }
  if (item?.text != null) {
    const label = document.createElement('label')
    label.textContent = '템플릿에서 바꿀 글자'
    const field = document.createElement('select')
    for (const [key, title] of [
      ['', '고정 문구'],
      ['headline', '제목'],
      ['subline', '회차 · 부제 · 예고'],
      ['credit', '작가 · 계정'],
    ])
      field.add(new Option(title, key))
    field.dataset.key = 'slot'
    field.value = item.slot ?? ''
    label.append(field)
    section.append(label)
  }
  if (item?.type === 'drawing') {
    const control = section.querySelector('.toon-control')
    control.innerHTML =
      b('editDrawing', '그림 편집', 'PencilRuler', 'primary') +
      field('transparent', '배경 투명하게', item.transparent !== false)
    drawingFields(control, item, api)
  }
  if (item?.type === 'image') {
    const control = section.querySelector('.toon-control')
    control.innerHTML =
      '<label>사진 표현<select data-key="photo"><option value="original">원본</option><option value="toon">만화 채색</option><option value="line">선화</option></select></label>'
    control.querySelector('select').value = item.photo ?? 'original'
  }
  if (item?.text != null)
    section.querySelector('.toon-control').append(
      speechControls(item, (patch) => {
        Object.assign(item, patch)
        const auto = fitSpeech(api.ctx, { ...item, w: undefined })
        const width = Math.min(panel.w * 0.9, Math.max(panel.w * 0.26, auto.w))
        const previous = item.w
        Object.assign(item, fitSpeech(api.ctx, { ...item, w: item.fixedWidth ? item.w : width }))
        if (!item.fixedWidth) {
          const shift = (previous - item.w) / 2
          const x = item.x + shift
          const next = item.overflow ? x : Math.max(0, Math.min(panel.w - item.w, x))
          item.tailX += item.x - next
          item.x = next
        }
        if (!item.target && item.tailY > 0 && item.tailY < item.h) item.tailY = item.h + item.fontSize
        const layer = section.querySelector('[data-cmd="layer:' + panel.items.indexOf(item) + '"]')
        if (layer) {
          layer.title = itemLabel(item)
          layer.querySelector('span').textContent = itemLabel(item)
        }
        const field = section.querySelector('[data-key=w]')
        field.value = Math.round(item.w)
        api.commit(false)
      }),
    )
  const art = tool === 'background' ? panel.background : item
  if (art && ['actor', 'effect', 'background'].includes(art.type))
    section.querySelector('.toon-control').append(
      artControls(art, (patch) => {
        Object.assign(art, patch)
        api.commit()
      }),
    )
  section.insertAdjacentHTML(
    'beforeend',
    `<div class="toon-layers"><div class="toon-row"><strong>${pi + 1}컷 요소</strong><small>${panel.items.length + Number(!!panel.background)}개</small></div>
 ${!panel.items.length && !panel.background ? '<p>‘추가’에서 캐릭터나 배경을 넣을 수 있어요.</p>' : ''}
 ${panel.items
   .map((i, j) => b('layer:' + j, itemLabel(i), layerIcons[i.type], item === i ? 'active' : ''))
   .reverse()
   .join('')}
 ${panel.background ? b('sampleBackground', '배경 · ' + panel.background.scene, 'Mountain') : ''}
 </div><details class="toon-common toon-settings" ${host.querySelector('.toon-settings')?.open ? 'open' : ''}><summary>페이지 공통 설정</summary>
 <label>작가 서명<input data-key="signature" maxlength="80" value="${esc(book.signature)}"></label>
 ${field('numbers', '페이지 번호', book.numbers)}${field('onion', '이전 장 비춰 보기', s.onion)}
 <p>${book.width} × ${page.height} px · ${book.mode === 'scroll' ? '스크롤 웹툰' : '페이지 만화'}</p></details>`,
  )
  section.onchange = (e) => {
    const input = e.target,
      key = input.dataset.key
    if (!key) return
    if (!input.reportValidity() || (input.type === 'number' && !input.value)) return
    const val =
      input.type === 'number'
        ? input.valueAsNumber
        : input.type === 'checkbox'
          ? input.checked
          : input.value
    if (key === 'signature' || key === 'numbers') {
      book[key] = val
      api.invalidate()
    } else if (key === 'onion') {
      s.onion = val
      api.paint()
      return
    } else if (key === 'color' || key === 'weight') {
      s.pen[key] = val
      return
    } else if (item) {
      if (key === 'w') {
        if (item.text != null) {
          item.fixedWidth = true
          Object.assign(item, fitSpeech(api.ctx, { ...item, w: val }))
        } else resizeItem(item, val / item.w)
      } else if (key === 'target') Object.assign(item, tail(item, panel), { target: val })
      else item[key] = key === 'opacity' ? val / 100 : val
    } else {
      page[key] = val
      if (key === 'height') api.invalidate()
      if (['margin', 'gutter', 'height'].includes(key)) reflow(book, page)
    }
    api.commit()
  }
  host.replaceChildren(section)
  host.scrollTop = oldScroll
}
