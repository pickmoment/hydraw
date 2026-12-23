import { openProject } from '../storage/project.js'
import { bitmap, render } from '../scene/index.js'

export function createFiles({
  state,
  drawings,
  modal,
  file,
  notify,
  tool,
  commit,
  update,
  dialog,
  displayDoc,
}) {
  function download(blob, ext) {
    const a = document.createElement('a')
    a.download = state.doc.name + '.' + ext
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }

  function saveProject() {
    download(
      new Blob([JSON.stringify(drawings.history.snapshot())], { type: 'application/json' }),
      'hydraw',
    )
  }
  async function saveSVG() {
    const { exportSVG } = await import('./svg.js')
    download(new Blob([exportSVG(state.doc)], { type: 'image/svg+xml' }), 'svg')
  }
  function savePNG(s, transparent) {
    try {
      render(state.doc, bitmap(s, state.doc), { s, transparent }).toBlob((blob) =>
        blob ? download(blob, 'png') : notify('이미지를 만들지 못했어요.'),
      )
    } catch {
      notify('더 낮은 해상도로 시도해 주세요.')
    }
  }
  file.onchange = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    e.target.value = ''
    try {
      const text = await f.text()
      if (f.name.toLowerCase().endsWith('.svg')) {
        const { readSVG } = await import('./svg.js')
        const l = readSVG(text, state.doc)
        state.doc.layers.push(l)
        tool('transform')
        commit()
        update()
        notify('SVG를 새 레이어로 가져왔어요.')
      } else {
        const history = openProject(JSON.parse(text))
        dialog(
          '프로젝트 열기',
          `<div class="stack"><p>파일을 그림 목록에 추가하고 엽니다.</p><div class="row"><button class="soft" data-action="dismiss">취소</button><button class="primary grow" id="go">열기</button></div></div>`,
        )
        modal.querySelector('#go').onclick = () => {
          modal.close()
          displayDoc(drawings.import(history))
        }
      }
    } catch {
      notify('파일을 열 수 없어요. SVG 또는 Hydraw 파일을 확인해 주세요.')
    }
  }
  return { saveProject, saveSVG, savePNG, load: () => file.click() }
}
