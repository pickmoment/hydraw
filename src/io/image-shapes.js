import { bitmap, pixelSize } from '../scene/canvas.js'
import { id, layer } from '../scene/model.js'
import { maxSide, placement } from '../shared/dimensions.js'
import VectorizeWorker from './vectorize-worker.js?worker&inline'

const modes = [
  { name: '기본', colors: 32, regions: 512, side: 640 },
  { name: '고화질', colors: 64, regions: 2000, side: 800 },
  { name: '정밀', colors: 128, regions: 5000, side: 1024 },
  { name: '초정밀', colors: 256, regions: 10000, side: 1280 },
]
const count = (n) => n.toLocaleString('ko-KR')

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

export function previewShapes({ source, size }, modal, dialog, doc, apply) {
  dialog(
    '이미지를 도형으로 변환',
    `
    <div class="stack image-shapes">
      <div class="size-preview"><canvas aria-label="도형 변환 미리보기"></canvas></div>
      <div class="line">
        <div class="shape-colors" aria-hidden="true"></div>
        <span class="small" role="status"></span>
      </div>
      <div class="shape-options">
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
              (n) => `<option value="${n}" ${n === modes[0].colors ? 'selected' : ''}>${n}색</option>`,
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
      </div>
      <p class="small shape-hint"></p>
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
  let shapes, worker, width, height
  function stop() {
    worker?.terminate()
    worker = null
  }
  function failed() {
    stop()
    status.textContent = '변환에 실패했어요. 색상 수나 도형 수를 줄여 보세요.'
  }
  function preview() {
    stop()
    const tier = modes.findIndex((m) => m.regions === +regions.value)
    const preset = modes[tier]
    mode.value = preset.colors === +colors.value ? String(tier) : 'custom'
    find('.shape-hint').textContent =
      tier >= 2
        ? '도형이 많으면 편집과 저장이 느려질 수 있어요. 작은 무늬는 단순해질 수 있습니다.'
        : '이어진 색 영역마다 도형을 만듭니다. 사진의 색과 작은 무늬는 단순해질 수 있어요.'
    status.textContent = '변환 중…'
    canvas.style.opacity = '0.4'
    swatches.replaceChildren()
    add.disabled = create.disabled = true
    try {
      const scale = Math.min(1, preset.side / Math.max(source.width, source.height))
      const sample = scale === 1 ? source : bitmap(scale, source)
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
        shapes = data
        draw()
      }
      task.onerror = () => {
        if (task === worker) failed()
      }
      task.postMessage({ pixels, colors: +colors.value, regions: preset.regions, minArea }, [
        pixels.data.buffer,
      ])
    } catch {
      failed()
    }
  }
  function draw() {
    const zoom = 960 / Math.max(width, height)
    canvas.width = Math.max(1, Math.round(width * zoom))
    canvas.height = Math.max(1, Math.round(height * zoom))
    ctx.scale(canvas.width / width, canvas.height / height)
    canvas.style.opacity = ''
    if (!shapes.length) {
      status.textContent = '변환할 색 영역이 없어요.'
      return
    }
    const palette = new Set()
    for (const shape of shapes) {
      ctx.fillStyle = shape.fill
      ctx.globalAlpha = shape.opacity ?? 1
      ctx.fill(new Path2D(shape.d), shape.rule)
      palette.add(shape.fill)
    }
    const entries = [...palette]
    const step = Math.ceil(entries.length / 32)
    for (let i = 0; i < entries.length; i += step) {
      const swatch = document.createElement('i')
      swatch.style.background = entries[i]
      swatches.append(swatch)
    }
    status.textContent = `${palette.size}색 · 도형 ${count(shapes.length)}개`
    add.disabled = create.disabled = false
  }
  function insert(newSize) {
    const { x, y, scale } = placement(size, newSize ?? doc)
    const items = shapes.map((shape) => ({
      ...shape,
      id: id(),
      m: [(scale * size.width) / width, 0, 0, (scale * size.height) / height, x, y],
    }))
    modal.close()
    apply(layer('이미지 도형', 'custom', items), newSize)
  }
  modal.addEventListener('close', stop, { once: true })
  mode.onchange = () => {
    const preset = modes[+mode.value]
    colors.value = preset.colors
    regions.value = preset.regions
    preview()
  }
  regions.onchange = colors.onchange = detail.onchange = preview
  add.onclick = () => insert()
  create.onclick = () => insert(size)
  preview()
}
