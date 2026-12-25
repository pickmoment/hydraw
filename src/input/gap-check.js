import { checkGaps, gapRadius } from '../geometry/gaps.js'
import { layerEditable } from '../scene/hierarchy.js'
import { resolveFillReference } from '../scene/fill-reference.js'
import { dist, mid } from './coordinates.js'

export function gapMarkers(gaps, px, current) {
  return gaps
    .map((g) => {
      const m = mid(g.a, g.b)
      const r = Math.max(11 * px, g.distance / 2 + 5 * px)
      return `<g data-gap-marker fill="none" opacity="${!current || current === g ? 1 : 0.55}">
        <circle cx="${m.x}" cy="${m.y}" r="${r}" stroke="white" stroke-width="${px * 5}"/>
        <circle cx="${m.x}" cy="${m.y}" r="${r}" stroke="#c54711" stroke-width="${px * 2.5}"/>
        <path d="${g.bridge}" stroke="#c54711" stroke-width="${px * 3}" stroke-linecap="round"/>
      </g>`
    })
    .join('')
}

export function createGapCheck(s, { commit, notify, overlay, panels }) {
  const bar = document.createElement('section')
  bar.className = 'float gap-check'
  bar.setAttribute('aria-label', '밑그림 영역 확인')
  bar.innerHTML = `
    <span role="status"></span>
    <div>
      <button class="soft" hidden>다음 틈</button>
      <button class="soft" hidden>연결 미리보기</button>
      <button class="primary" hidden>연결 적용</button>
      <button aria-label="영역 확인 닫기">닫기</button>
    </div>`
  document.querySelector('#stage').append(bar)
  const status = bar.querySelector('span')
  const [next, compare, apply, done] = bar.querySelectorAll('button')
  const reference = () => resolveFillReference(s.doc, s.currentLayer, s.fillReference, 'sketch')
  const writable = (ref) => layerEditable(s.currentLayer) && ref.references.includes(s.currentLayer)
  let point, result, paths
  let index = 0
  let preview = false
  const current = () => result?.group ?? result?.gaps[index]
  const markers = () => result?.group?.bridges ?? result?.gaps

  function render() {
    const gap = current()
    const face = preview ? gap : result
    let message = '확인할 곳을 눌러 주세요.'
    if (face) {
      const area = face.d ? face.size.toLocaleString('ko-KR') + '픽셀' : '열린 영역'
      const count = result.group
        ? `틈 ${markers().length}곳 함께 연결`
        : gap
          ? `틈 ${index + 1}/${result.gaps.length} · ${+gap.distance.toFixed(1)}px`
          : result.limited
            ? '가까운 후보에 연결할 틈 없음'
            : `${gapRadius}px 이내에 연결할 틈 없음`
      message = `${preview ? '연결 후 ' : ''}${area} · ${count}`
      if (gap && !writable(reference()))
        message += layerEditable(s.currentLayer)
          ? ' · 연결하려면 현재 레이어를 참조 범위에 포함하세요.'
          : ' · 연결하려면 현재 레이어의 표시와 잠금을 확인하세요.'
    }
    status.textContent = message
    next.hidden = !gap || result.gaps.length < 2
    compare.hidden = !gap
    compare.textContent = preview ? '원래 영역' : '연결 미리보기'
    apply.hidden = !preview || !writable(reference())
    apply.textContent = result?.group ? `틈 ${markers().length}곳 연결 적용` : '연결 적용'
    overlay()
  }

  function tap(p) {
    const hit = markers()?.findIndex((g) => dist(mid(g.a, g.b), p) * s.view.s < 15)
    if (hit >= 0) {
      index = hit
      preview = true
    } else {
      const ref = reference()
      if (ref.warning) {
        close()
        notify(ref.warning)
        return
      }
      paths = ref.dividers
      point = p
      result = checkGaps(s.doc, paths, p)
      index = 0
      preview = false
    }
    render()
  }

  function remove() {
    bar.remove()
    s.fillCheck = null
  }
  function close() {
    remove()
    overlay()
    panels()
    document.querySelector('#art').focus({ preventScroll: true })
  }
  done.onclick = close
  compare.onclick = () => {
    preview = !preview
    render()
  }
  next.onclick = () => {
    index = (index + 1) % result.gaps.length
    render()
  }
  apply.onclick = () => {
    const ref = reference()
    if (
      !writable(ref) ||
      ref.dividers.length !== paths.length ||
      ref.dividers.some((d, i) => d !== paths[i])
    ) {
      close()
      notify('밑그림이나 참조 범위가 바뀌었어요. 영역을 다시 확인하세요.')
      return
    }
    const layer = s.currentLayer
    const bridges = result.group?.bridges ?? [current()]
    layer.dividers = [...(layer.dividers ?? []), ...bridges.map((g) => g.bridge)]
    close()
    commit()
    notify(`현재 레이어에 밑그림 연결선 ${bridges.length}개를 추가했어요.`)
  }

  function guide(px) {
    if (!result) return ''
    const gap = current()
    const { d } = preview ? gap : result
    const top = Math.min(point.y, ...markers().map((g) => g.a.y)) * s.view.s + s.view.y
    bar.classList.toggle('lower', top < 150)
    let html = d
      ? `<path data-area-preview d="${d}" fill="#1db788" fill-opacity=".38" fill-rule="evenodd" stroke="#007958" stroke-width="${px * 1.5}"/>`
      : ''
    html += `<circle cx="${point.x}" cy="${point.y}" r="${px * 5}" fill="#ef6925" stroke="white" stroke-width="${px * 2}"/>`
    return html + gapMarkers(markers(), px, result.group ? null : gap)
  }
  status.textContent = '확인할 곳을 눌러 주세요.'
  return { tap, remove, close, guide }
}
