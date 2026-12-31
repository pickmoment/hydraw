import { render, resizeProject } from '../scene/index.js'
import { bindSize, sizeFields } from './size.js'
import { escape as esc } from '../shared/escape.js'
import { $, btn, notify } from './dom.js'
import { layerVisible, layerEditable } from '../scene/hierarchy.js'
import { createDrawingLibrary } from './drawing-library.js'

export function showLayerTransfer(dialog, state) {
  const targets = [...state.doc.layers].reverse().filter((l) => l !== state.currentLayer)
  const options = targets.map((l) => {
    const info = l.locked ? ' · 잠김' : !layerVisible(l) ? ' · 숨김' : ''
    return `<option value="${esc(l.id)}" ${layerEditable(l) ? '' : 'disabled'}>${esc(l.name + info)}</option>`
  })
  dialog(
    '다른 레이어로',
    `<div class="stack">
    <p class="small">‘${esc(state.currentLayer.name)}’에서 선택한 ${state.dividerSelection.length ? '밑그림 선' : '도형'}을 같은 위치에 놓습니다.</p>
    <label>대상 레이어<select id="transfer-layer" autofocus>${options.join('')}<option value="">새 레이어 만들기</option></select></label>
    <div class="row drawing-actions">
      <button data-action="transfer:copy" class="soft">복사</button>
      <button data-action="transfer:move" class="primary">이동</button>
    </div></div>`,
  )
}

export function createDialogs({ state, modal, session, tools, defaultKeys, commit, update }) {
  const { gallery, drawingList, disconnectPreviews } = createDrawingLibrary({
    state,
    modal,
    session,
    dialog,
  })

  function dialog(title, body) {
    disconnectPreviews()
    if (modal.open) modal.close()
    modal.innerHTML = `<div class="heading"><h2 id="modal-title">${title}</h2>${btn('dismiss', 'X', '닫기')}</div>${body}`
    modal.showModal()
    return modal
  }
  function saveRecovery() {
    const warning = () => session.recovery || '열지 못한 그림의 원본 기록을 내려받을 수 있어요.'
    dialog(
      '자동 저장 복구',
      `<div class="stack">
        <p class="recovery-message" role="status">${esc(warning())}</p>
        <div class="row drawing-actions">
          <button class="primary" type="button" id="acknowledgeRecovery">알림 확인</button>
          <button class="primary" type="button" id="retrySave">다시 저장</button>
          <button class="soft" data-action="save">Hydraw 파일 저장</button>
          <button class="soft" data-action="libraryBackup">목록 백업</button>
          ${session.recoveryBackup ? '<button class="soft" type="button" id="downloadRecovery">복구 데이터 받기</button>' : ''}
        </div>
      </div>`,
    )
    const message = modal.querySelector('.recovery-message')
    const retry = modal.querySelector('#retrySave')
    const acknowledge = modal.querySelector('#acknowledgeRecovery')
    function refreshActions() {
      acknowledge.hidden = session.saved !== 'saved' || !session.recovery
      retry.hidden = session.saved === 'saved'
    }
    refreshActions()
    acknowledge.onclick = () => {
      session.acknowledgeRecovery()
      modal.close()
    }
    retry.onclick = async () => {
      retry.disabled = true
      message.textContent = '저장 중…'
      const saved = await session.persist()
      if (!modal.open || !message.isConnected) return
      message.textContent = saved && !session.recovery ? '그림을 이 브라우저에 저장했어요.' : warning()
      retry.disabled = false
      refreshActions()
    }
    const download = modal.querySelector('#downloadRecovery')
    if (download)
      download.onclick = () => {
        download.disabled = true
        try {
          const data = session.recoveryBackup
          const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
          const link = document.createElement('a')
          link.href = url
          link.download = 'Hydraw-복구.json'
          link.click()
          setTimeout(() => URL.revokeObjectURL(url), 30000)
        } catch {
          message.textContent = '복구 데이터를 내려받지 못했어요.'
        } finally {
          download.disabled = false
        }
      }
  }
  function resize() {
    dialog(
      '그림 크기 변경',
      `<div class="stack">${sizeFields(state.doc)}
      <div class="size-preview"><canvas aria-label="크기 변경 미리보기"></canvas></div>
      <select id="resizeMode" aria-label="크기 변경 방식">
        <option value="fit">그림을 비율에 맞춰 확대·축소</option>
        <option value="canvas">캔버스만 변경</option>
      </select>
      <p class="small" id="resizeHint"></p>
      <div class="row"><button class="soft" data-action="dismiss">취소</button>
      <button class="primary grow" data-action="applySize">적용</button></div></div>`,
    )
    bindSize(modal, (size, mode) => {
      $('#resizeHint').textContent =
        mode === 'canvas'
          ? '그림 크기는 그대로 두고 중앙에 배치해요. 캔버스 밖의 내용은 가려지며 삭제되지 않아요.'
          : '모든 레이어를 같은 비율로 조절해 중앙에 배치해요. 남는 공간은 배경색으로 채워져요.'
      const preview = resizeProject(structuredClone(state.doc), size, mode)
      render(preview, modal.querySelector('canvas'), {
        s: Math.min(900 / size.width, 420 / size.height),
      })
    })
  }
  function nameForm(title, name, apply, cancel) {
    dialog(
      title,
      `<form class="stack"><input required maxlength="60" value="${esc(name)}" aria-label="이름" autofocus>
        <div class="row">${cancel ? `<button type="button" class="soft" data-action="${cancel}">취소</button>` : ''}
        <button class="primary grow">확인</button></div></form>`,
    )
    const field = modal.querySelector('input')
    field.select()
    modal.querySelector('form').onsubmit = (e) => {
      e.preventDefault()
      const value = field.value.trim()
      if (value) apply(value)
    }
  }
  function rename(layer) {
    nameForm('레이어 이름 변경', layer.name, (name) => {
      layer.name = name
      modal.close()
      commit()
      update()
    })
  }
  function drawingName(name, apply, fromList) {
    nameForm(
      state.animation ? '애니메이션 이름 변경' : '그림 이름 변경',
      name,
      apply,
      fromList ? 'drawingList' : 'dismiss',
    )
  }
  function confirmDrawingDelete(id, name) {
    dialog(
      '그림 삭제',
      `<div class="stack"><p class="drawing-delete-name">‘${esc(name)}’ 그림과 편집 기록을 이 브라우저에서 삭제할까요?</p>
      <div class="row drawing-actions"><button class="soft" data-action="drawingList" autofocus>취소</button>
      <button class="soft danger" data-action="drawingRemove:${encodeURIComponent(id)}">삭제</button></div></div>`,
    )
  }
  const shortcutLabels = { ...tools, draw: '누르고 그리기' }
  function help() {
    const shortcuts = (items) =>
      `<dl>${items.map(([label, key]) => `<div class="line"><dt>${label}</dt><dd><kbd>${key}</kbd></dd></div>`).join('')}</dl>`
    const toolKeys = Object.entries(shortcutLabels).map(([id, label]) => [label, state.keys[id]])
    if (!Object.values(state.keys).includes('C')) toolKeys.push(['색상 패널', 'C'])
    if (!Object.values(state.keys).includes('L')) toolKeys.push(['레이어 목록', 'L'])
    toolKeys.push(['스포이트', 'I'])
    dialog(
      '그리기 가이드',
      `<div class="stack guide">
        <h3>밑그림으로 시작하기</h3>
        <p class="small">밑그림 → 인체 모형 추가에서 손발의 점을 끌어 포즈를 만들고 빈 곳을 끌어 시점을 돌려 보세요. 캔버스에 추가하면 일반 밑그림 선이 되어 각 선을 따로 편집할 수 있어요.</p>
        <p class="small">입체 모형에서 구, 원통, 직육면체를 조립해 보세요. 빈 곳을 끌어 시점을 정하고 캔버스에 추가하세요. 밑그림 선을 선택해 내 부품에 저장하면 다른 그림에서도 쓸 수 있어요.</p>
        <div class="row"><button class="primary grow" data-action="addSolid">입체 모형 추가</button><button class="soft grow" data-action="parts">내 부품</button></div>
        <div class="line"><h3>도구 단축키</h3><button data-action="keys" class="soft">도구 단축키 변경</button></div>
        ${shortcuts(toolKeys)}
        <p class="small">캔버스 위에서 ${state.keys.draw} 키를 누른 채 마우스를 움직이면 클릭 없이 그려요. 키를 떼면 한 획을 마치고, 누른 채 Esc를 누르면 취소해요.</p>
        <p class="small">선택한 도구를 한 번 더 누르면 설정이 열립니다. 선택 도구로 대상을 두 번 누르면 노드나 텍스트를 편집할 수 있어요.</p>
        <p class="small">그림판 옆의 레이어 버튼을 누르고 작업할 레이어를 고르세요. 채우기와 따라 그리기에서는 참조 범위를 따로 고를 수 있어요.</p>
        <p class="small">채색 설정에서 ‘채우기’로 면에 재료를 입힌 뒤 ‘붓결’로 문질러 결을 바꿔 보세요. 화실에서는 ‘터치감’을 펼쳐 획의 시작과 끝 가늘기, 필압과 속도 반응, 질감, 손떨림 보정을 조절하세요.</p>
        <p class="small">화실 버튼을 눌러 아홉 가지 재료 중 하나를 고르세요. 설정 제목의 재료 이름을 누르면 다른 재료로 바꿀 수 있어요. ‘선 따라’로 밑그림 점선을 따라 그려 보세요. ‘영역 안’은 밑그림과 캔버스 테두리가 나눈 칸 중 처음 누른 곳에 색을 입혀요. ‘경계 지킴’을 낮추면 선 너머로 조금씩 번져요. ‘틈새 허용치’로 작은 틈을 임시로 이으면 주황색 선이 보여요. 0px로 설정하면 원래 선만 사용해요.</p>
        <p class="small">밑색 위에 그림자와 빛을 따로 그릴 때는 각 레이어에서 ‘아래 레이어 영역에만 그리기’를 켜세요. 화살표가 이어진 레이어는 같은 밑색을 참조해요.</p>
        <p class="small">채우기의 채색 경계를 ‘밑그림’, ‘그림’, ‘모두’ 중에서 고르세요. 눈 버튼으로 숨긴 점선도 경계가 돼요. 점선을 제외하려면 ‘그림’을 고르거나 해당 레이어를 숨기세요.</p>
        <p class="small">도구 모음 끝의 대칭을 누르면 현재 도구를 유지하면서 대칭 축과 분할 수를 설정할 수 있어요.</p>
        <h3>메뉴와 화면 이동</h3>
        ${shortcuts([
          ['도움말 및 단축키', '?'],
          ['메뉴와 도구 탐색', '방향키'],
          ['항목 실행', 'Enter'],
          ['패널 닫기', 'Esc'],
          ['다음 항목 · 이전 항목', 'Tab · Shift Tab'],
          ['집중 모드 전환', '1'],
          ['화면 이동', 'Space + 드래그'],
          ['확대와 축소', '휠'],
          ['그림 전체 맞춤', '0'],
          ['선택 영역 맞춤', '2'],
          ['밑그림 선 표시 전환', '3'],
        ])}
        <h3>선택과 편집</h3>
        ${shortcuts([
          ['여러 개 선택', '드래그 · Shift + 클릭'],
          ['전체 선택', 'Ctrl A'],
          ['도형·밑그림 복사 · 붙여넣기', 'Ctrl C · Ctrl V'],
          ['제자리에 붙여넣기', 'Ctrl Shift V'],
          ['복제 · 삭제', 'Ctrl D · Delete'],
          ['그룹화 · 그룹 해제', 'Ctrl G · Ctrl Shift G'],
          ['한 단계 뒤로 · 앞으로', 'Ctrl [ · Ctrl ]'],
          ['맨 뒤로 · 맨 앞으로', 'Ctrl Shift [ · Ctrl Shift ]'],
          ['전체 노드 좁히기 · 넓히기', '[ · ]'],
          ['텍스트 확정 · 취소', 'Ctrl Enter · Esc'],
          ['실행 취소 · 다시 실행', 'Ctrl Z · Ctrl Shift Z'],
        ])}
        <h3>파일</h3>
        ${shortcuts([
          ['프로젝트 열기', 'Ctrl O'],
          ['Hydraw 파일 저장', 'Ctrl S'],
        ])}
        <p class="small">그림은 이 브라우저에 자동 저장돼요. 다른 기기에서 이어 그리려면 그림 메뉴에서 ‘Hydraw 파일 저장’을 선택하세요.</p>
        <p class="small">‘SVG로 새 그림’은 별도 그림을 만듭니다. 편집 중인 그림에 레이어를 추가하려면 그림 메뉴의 ‘삽입’에서 ‘현재 그림에 SVG 추가’를 선택하세요.</p>
        <p class="small">그림 메뉴의 ‘삽입 → 이미지 변환’에서 PNG, JPG, WebP, BMP를 고르고 편집 가능한 도형이나 밑그림을 만드세요. 밑그림의 ‘주요 윤곽선’은 작은 무늬와 약한 색 차이를 줄이고, ‘외곽선만’은 바깥 윤곽을 남겨요. 윤곽선 민감도를 높이면 더 작은 변화도 선으로 나와요. 원본 위에 그릴 때는 ‘사진 밑그림 추가’를 사용하세요.</p>
      </div>`,
    )
  }
  function shortcuts() {
    dialog(
      '도구 단축키',
      `<form class="stack">${Object.entries(shortcutLabels)
        .map(
          ([k, t]) =>
            `<label class="line">${t}<input style="width:64px;text-align:center;text-transform:uppercase" name="${k}" value="${state.keys[k]}" maxlength="1" required></label>`,
        )
        .join('')}
 <p class="small">스포이트에 지정된 I를 제외한 영문 한 글자를 사용하세요.</p><p id="error" role="alert"></p><div class="row"><button type="button" class="soft">기본값</button><button type="submit" class="primary grow">적용</button></div></form>`,
    )
    const form = modal.querySelector('form')
    for (const field of form.querySelectorAll('input')) field.onfocus = () => field.select()
    form.querySelector('button').onclick = () => {
      for (const [k, v] of Object.entries(defaultKeys)) form.elements[k].value = v
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      const keys = Object.fromEntries(Array.from(new FormData(form), ([k, v]) => [k, v.toUpperCase()]))
      const list = Object.values(keys)
      if (list.some((k) => !/^[A-HJ-Z]$/.test(k)) || new Set(list).size !== list.length) {
        $('#error').textContent = '중복 없이 서로 다른 키를 입력하세요.'
        return
      }
      state.keys = keys
      try {
        localStorage.setItem('hydraw-shortcuts', JSON.stringify(keys))
      } catch {
        notify('이번 세션에서만 적용됩니다.')
      }
      modal.close()
      update()
    }
  }

  modal.addEventListener('click', (e) => {
    if (
      e.target === modal &&
      !(
        e.clientX >= modal.offsetLeft &&
        e.clientX <= modal.offsetLeft + modal.offsetWidth &&
        e.clientY >= modal.offsetTop &&
        e.clientY <= modal.offsetTop + modal.offsetHeight
      )
    )
      modal.close()
  })
  modal.addEventListener('close', () => {
    if (!modal.open) disconnectPreviews()
  })

  return {
    dialog,
    gallery,
    drawingList,
    saveRecovery,
    drawingName,
    confirmDrawingDelete,
    resize,
    rename,
    help,
    shortcuts,
  }
}
