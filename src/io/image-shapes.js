import { bitmap, pixelSize } from '../scene/canvas.js'
import { id, layer, transformDivider } from '../scene/model.js'
import { dividerEdges } from '../geometry/dividers.js'
import { flood, regionPath } from '../geometry/fill.js'
import { maxSide, placement } from '../shared/dimensions.js'
import VectorizeWorker from './vectorize-worker.js?worker&inline'

const modes = [
  { name: '기본', colors: 32, regions: 512, side: 640 },
  { name: '고화질', colors: 64, regions: 2000, side: 800 },
  { name: '정밀', colors: 128, regions: 5000, side: 1024 },
  { name: '초정밀', colors: 256, regions: 10000, side: 1280 },
]
const count = (n) => n.toLocaleString('ko-KR')
const hints = {
  sketch: '맞닿은 색 면의 경계를 한 줄로 만듭니다. 원본 사진은 저장되지 않아요.',
  contours:
    '작은 무늬와 미세한 명암을 줄이고 주요 경계를 남깁니다. 더 많은 선을 남기려면 민감도를 높이세요.',
  outline: '안쪽 선을 빼고 바깥 테두리만 남깁니다. 배경이 투명하거나 단색인 이미지에 잘 맞아요.',
  ink: '흰 바탕의 어두운 선을 중심선으로 만듭니다. 흐린 선까지 남기려면 인식 기준을 높이세요.',
  both: '점선과 도형을 각각 새 레이어에 넣습니다. 화풍은 도형에만 적용됩니다.',
}

export async function readBitmap(file) {
  const source = await createImageBitmap(file)
  try {
    const side = Math.max(source.width, source.height)
    const size = pixelSize(Math.min(1, maxSide / side), source)
    const canvas = bitmap(Math.min(1, modes.at(-1).side / side), source)
    const { width, height } = canvas
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, width, height)
    return { size, source: canvas }
  } finally {
    source.close()
  }
}

export function previewShapes({ source, size }, modal, dialog, doc, apply, sketch = false) {
  let output = sketch ? 'sketch' : 'shapes'
  dialog(
    '이미지 변환',
    `
    <div class="stack image-shapes">
      <div class="segment" role="group" aria-label="변환 결과">
        <button data-output="shapes">도형</button>
        <button data-output="sketch">밑그림</button>
        <button data-output="both">도형 + 밑그림</button>
      </div>
      <div class="shape-grid">
        <div class="stack">
          <div class="size-preview"><canvas aria-label="이미지 변환 미리보기"></canvas></div>
          <div class="line">
            <div class="shape-stats">
              <span class="small" role="status"></span>
              <div class="shape-colors" aria-hidden="true"></div>
            </div>
            <button id="shape-original" class="soft" aria-pressed="false">원본 비교</button>
          </div>
          <p class="small" id="shape-probe" aria-live="polite" hidden></p>
        </div>
        <div class="stack">
          <div class="shape-options">
            <label hidden id="shape-method">밑그림 방식
              <select id="shape-lines">
                <option value="sketch">색 면 경계</option>
                <option value="contours">주요 윤곽선</option>
                <option value="outline">외곽선만</option>
                <option value="ink">선화 중심선</option>
              </select>
            </label>
            <label>변환 모드
              <select id="shape-mode">
                ${modes.map(({ name }, i) => `<option value="${i}">${name}</option>`).join('')}
                <option value="custom" disabled>직접 설정</option>
              </select>
            </label>
            <label>최대 도형 수
              <select id="shape-regions">
                ${modes.map(({ regions }) => `<option value="${regions}">${count(regions)}개</option>`).join('')}
              </select>
            </label>
            <label>최대 색상 수
              <select id="shape-colors">${[2, 4, 6, 8, 12, 16, 24, ...modes.map((m) => m.colors)]
                .map(
                  (n) =>
                    `<option value="${n}" ${n === modes[0].colors ? 'selected' : ''}>${n}색</option>`,
                )
                .join('')}</select>
            </label>
            <label>세부 묘사
              <select id="shape-detail">
                <option value="4000">간단하게</option>
                <option value="20000" selected>보통</option>
                <option value="100000">세밀하게</option>
              </select>
            </label>
            <label class="shape-range" hidden>검은 선 인식 기준 <b>160</b>
              <input id="shape-threshold" type="range" min="0" max="255" value="160">
            </label>
            <label class="shape-range" hidden>윤곽선 민감도 <b>50</b>
              <input id="shape-sensitivity" type="range" min="0" max="100" value="50">
            </label>
          </div>
          <div class="shape-flags">
            <label><input type="checkbox" id="shape-ghost">원본 비춰 보기</label>
            <label><input type="checkbox" id="shape-style">변환 후 화풍 편집</label>
          </div>
          <p class="small shape-hint"></p>
        </div>
      </div>
      <div class="row drawing-actions">
        <button class="soft" data-action="dismiss">취소</button>
        <button class="soft grow" id="shapes-new">새 그림으로 열기</button>
        <button class="primary grow" id="shapes-add">새 레이어로 추가</button>
      </div>
    </div>`,
  )
  const find = (selector) => modal.querySelector(selector)
  const canvas = find('canvas')
  const ctx = canvas.getContext('2d')
  const mode = find('#shape-mode'),
    regions = find('#shape-regions')
  const colors = find('#shape-colors'),
    detail = find('#shape-detail')
  const add = find('#shapes-add'),
    create = find('#shapes-new')
  const status = find('[role=status]')
  const swatches = find('.shape-colors')
  const style = find('#shape-style'),
    ghost = find('#shape-ghost')
  const lines = find('#shape-lines'),
    threshold = find('#shape-threshold'),
    sensitivity = find('#shape-sensitivity')
  const compare = find('#shape-original'),
    probe = find('#shape-probe')
  let shapes,
    dividers,
    worker,
    width,
    height,
    edges,
    sample,
    original = false
  const fills = new Map()
  const buttons = modal.querySelectorAll('[data-output]')
  function stop() {
    worker?.terminate()
    worker = null
  }
  function failed(kind) {
    stop()
    if (kind === 'ink')
      status.textContent = '중심선을 추출하지 못했어요. 인식 기준이나 변환 모드를 낮춰 보세요.'
    else if (kind === 'contours' || kind === 'outline')
      status.textContent = '윤곽선을 추출하지 못했어요. 민감도나 변환 모드를 낮춰 보세요.'
    else status.textContent = '변환할 수 없어요. 색상 수나 최대 도형 수를 줄여 보세요.'
    canvas.width = 1
    canvas.height = 1
    canvas.style.opacity = ''
  }
  function preview() {
    stop()
    const kind = output === 'sketch' ? lines.value : output
    const contour = kind === 'contours' || kind === 'outline'
    const hidePalette = contour || kind === 'ink'
    edges = shapes = dividers = undefined
    original = false
    compare.disabled = true
    compare.setAttribute('aria-pressed', 'false')
    fills.clear()
    probe.hidden = true
    for (const b of buttons) {
      b.classList.toggle('active', b.dataset.output === output)
      b.setAttribute('aria-pressed', String(b.dataset.output === output))
    }
    find('#shape-method').hidden = output !== 'sketch'
    threshold.parentElement.hidden = kind !== 'ink'
    sensitivity.parentElement.hidden = !contour
    regions.parentElement.hidden = colors.parentElement.hidden = hidePalette
    style.parentElement.hidden = output === 'sketch'
    ghost.parentElement.hidden = output !== 'sketch'
    swatches.hidden = output === 'sketch'
    const tier = modes.findIndex((m) => m.regions === +regions.value)
    const preset = modes[tier]
    mode.value = hidePalette || preset.colors === +colors.value ? String(tier) : 'custom'
    find('.shape-hint').textContent =
      hints[kind] ??
      (tier >= 2
        ? '도형이 많으면 편집과 저장이 느려질 수 있어요. 작은 무늬는 단순해질 수 있습니다.'
        : '이어진 색 영역마다 도형을 만듭니다. 사진의 색과 작은 무늬는 단순해질 수 있어요.')
    status.textContent = '변환 중…'
    canvas.style.opacity = '0.4'
    swatches.replaceChildren()
    add.disabled = create.disabled = true
    try {
      const scale = Math.min(1, preset.side / Math.max(source.width, source.height))
      sample = scale === 1 ? source : bitmap(scale, source)
      width = sample.width
      height = sample.height
      const g = sample.getContext('2d')
      if (sample !== source) {
        g.imageSmoothingQuality = 'high'
        g.drawImage(source, 0, 0, width, height)
      }
      const pixels = g.getImageData(0, 0, width, height)
      const minArea = Math.ceil((((width * height) / +detail.value) * modes[0].regions) / preset.regions)
      // Cancelling or changing settings terminates the old computation, even
      // for the offline single-file build. Only the latest preview can apply.
      const task = (worker = new VectorizeWorker())
      task.onmessage = ({ data }) => {
        if (task !== worker || !modal.open || !canvas.isConnected) return
        stop()
        shapes = Array.isArray(data) ? data : (data.shapes ?? [])
        dividers = data.dividers ?? []
        draw()
        summary()
      }
      task.onerror = (event) => {
        event.preventDefault()
        if (task === worker) failed(kind)
      }
      task.postMessage(
        {
          pixels,
          colors: +colors.value,
          regions: preset.regions,
          minArea,
          mode: kind,
          threshold: +threshold.value,
          sensitivity: +sensitivity.value,
        },
        [pixels.data.buffer],
      )
    } catch {
      failed(kind)
    }
  }
  function draw() {
    if (!shapes) return
    const zoom = 960 / Math.max(width, height)
    canvas.width = Math.max(1, Math.round(width * zoom))
    canvas.height = Math.max(1, Math.round(height * zoom))
    ctx.scale(canvas.width / width, canvas.height / height)
    canvas.style.opacity = ''
    if (original) {
      ctx.drawImage(sample, 0, 0)
      return
    }
    if (output === 'sketch') {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
      if (ghost.checked) {
        ctx.globalAlpha = 0.26
        ctx.drawImage(sample, 0, 0)
        ctx.globalAlpha = 1
      }
    }
    for (const shape of shapes) {
      ctx.fillStyle = shape.fill
      ctx.globalAlpha = shape.opacity ?? 1
      ctx.fill(new Path2D(shape.d), shape.rule)
    }
    if (!dividers.length) return
    ctx.fillStyle = '#ffb532'
    ctx.globalAlpha = 0.72
    for (const path of fills.values()) ctx.fill(path, 'evenodd')
    ctx.globalAlpha = 1
    const boundary = new Path2D(dividers.join(''))
    if (shapes.length) {
      ctx.strokeStyle = '#ffffffc9'
      ctx.lineWidth = 5 / zoom
      ctx.stroke(boundary)
    }
    ctx.strokeStyle = '#087cb5'
    ctx.lineWidth = 3.5 / zoom
    ctx.setLineDash([11 / zoom, 6 / zoom])
    ctx.stroke(boundary)
  }
  function summary() {
    compare.disabled = false
    if (output !== 'shapes' && !dividers.length) {
      status.textContent = '밑그림으로 만들 선이 없어요.'
      return
    }
    if (output !== 'sketch' && !shapes.length) {
      status.textContent = '변환할 색 영역이 없어요.'
      return
    }
    const palette = new Set(shapes.map((shape) => shape.fill))
    const entries = [...palette]
    const step = Math.ceil(entries.length / 32)
    for (let i = 0; i < entries.length; i += step) {
      const swatch = document.createElement('i')
      swatch.style.background = entries[i]
      swatches.append(swatch)
    }
    const stats = []
    if (shapes.length) stats.push(`${palette.size}색 · 도형 ${count(shapes.length)}개`)
    if (dividers.length) {
      stats.push(`점선 ${count(dividers.length)}개`)
      probe.hidden = false
      probe.textContent = '점선 안을 눌러 시험 채색하세요. 시험 색은 저장되지 않아요.'
    }
    status.textContent = stats.join(' · ')
    add.disabled = create.disabled = false
  }
  // The fill solver rejects regions that escape the paper. Keep a clear
  // border in both the sample grid and the final document, including photos
  // whose background reaches all four sides of the source bitmap.
  canvas.onclick = (event) => {
    if (original || !dividers?.length) return
    const box = canvas.getBoundingClientRect()
    const x = Math.floor(((event.clientX - box.left) * width) / box.width)
    const y = Math.floor(((event.clientY - box.top) * height) / box.height)
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const w = width + 4,
      h = height + 4
    edges ??= dividerEdges(dividers, w, h, 2)
    const area = flood(null, w, h, (y + 2) * w + x + 2, edges)
    if (!area) {
      probe.textContent = '열린 경계입니다. 추가 후 채우기에서 틈을 확인하세요.'
      return
    }
    const key = area.region.indexOf(1)
    if (fills.has(key)) fills.delete(key)
    else fills.set(key, new Path2D(regionPath(area.region, w, h, 2, area)))
    probe.textContent = `시험 채색 ${fills.size}곳 · 같은 면을 다시 누르면 지워집니다.`
    draw()
  }
  function insert(newSize) {
    if (dividers.length && newSize)
      newSize = {
        width: Math.min(maxSide, newSize.width + 4),
        height: Math.min(maxSide, newSize.height + 4),
      }
    const target = newSize ?? doc
    const margin = dividers.length
      ? Math.min(2, Math.floor((Math.min(target.width, target.height) - 1) / 2))
      : 0
    const { x, y, scale } = placement(size, {
      width: target.width - 2 * margin,
      height: target.height - 2 * margin,
    })
    const m = [
      (scale * size.width) / width,
      0,
      0,
      (scale * size.height) / height,
      x + margin,
      y + margin,
    ]
    const layers = []
    if (dividers.length) {
      const guide = layer('이미지 밑그림')
      const transform = new DOMMatrix(m)
      guide.dividers = dividers.map((d) => transformDivider(d, transform))
      layers.push(guide)
    }
    if (shapes.length)
      layers.push(
        layer(
          '이미지 도형',
          'custom',
          shapes.map((shape) => ({ ...shape, id: id(), m })),
        ),
      )
    modal.close()
    apply(layers, newSize, shapes.length > 0 && style.checked)
  }
  // The reusable modal can be reopened immediately for look editing. Release
  // the source canvas and the hit-test grid without removing the new editor.
  const root = find('.image-shapes')
  modal.addEventListener('close', function cleanup() {
    if (modal.open && root.isConnected) return
    stop()
    root.remove()
    modal.removeEventListener('close', cleanup)
  })
  mode.onchange = () => {
    const preset = modes[+mode.value]
    colors.value = preset.colors
    regions.value = preset.regions
    preview()
  }
  for (const b of buttons)
    b.onclick = () => {
      if (output === b.dataset.output) return
      output = b.dataset.output
      preview()
    }
  for (const slider of [threshold, sensitivity]) {
    slider.oninput = () => {
      slider.parentElement.querySelector('b').textContent = slider.value
      slider.style.setProperty('--p', (slider.value / slider.max) * 100 + '%')
    }
    slider.oninput()
    slider.onchange = preview
  }
  lines.onchange = regions.onchange = colors.onchange = detail.onchange = preview
  compare.onclick = () => {
    original = !original
    compare.setAttribute('aria-pressed', String(original))
    probe.hidden = original || !dividers.length
    draw()
  }
  ghost.onchange = draw
  add.onclick = () => insert()
  create.onclick = () => insert(size)
  preview()
}
