const directions = {
  0: '↑ 위',
  45: '↗ 오른쪽 위',
  90: '→ 오른쪽',
  135: '↘ 오른쪽 아래',
  180: '↓ 아래',
  225: '↙ 왼쪽 아래',
  270: '← 왼쪽',
  315: '↖ 왼쪽 위',
}

export function fingerPreferences(saved) {
  const distance = saved?.distance
  return {
    enabled: saved?.enabled === true,
    angle: Object.hasOwn(directions, saved?.angle) ? Number(saved.angle) : 0,
    distance: Number.isInteger(distance) && distance >= 24 && distance <= 100 ? distance : 56,
    side: saved?.side === 'right' ? 'right' : 'left',
    position: saved?.position === 'fixed' ? 'fixed' : 'near',
  }
}

export function fingerSettings({ state, input, preference }, controls) {
  const { checkbox, reopen, range, sel, row, note, $ } = controls
  const { enabled, distance, angle, side, position } = state.finger
  function update(changes) {
    input.cancelFinger()
    preference('finger', { ...state.finger, ...changes })
    input.overlay()
  }
  const check = checkbox(enabled, (value) => {
    update({ enabled: value })
    reopen()
    $('.finger-toggle input').focus({ preventScroll: true })
  })
  const toggle = `<label class="line option finger-toggle">손가락 모드${check}</label>`
  const placement = sel(
    '상태 설명 위치',
    { near: '표시점 옆', fixed: '그림 위쪽 고정' },
    position,
    (v) => update({ position: v }),
  )
  const status = `<label class="line finger-position">상태 설명 위치${placement}</label>`
  if (!enabled) return toggle + status
  const direction = sel('표시점 방향', directions, String(angle), (v) => update({ angle: Number(v) }))
  const button = sel('실행 버튼 위치', { left: '버튼 왼쪽', right: '버튼 오른쪽' }, side, (v) =>
    update({ side: v }),
  )
  const offset = range('표시점 거리', distance, (v) => update({ distance: v }), 24, 100, 'px')
  const help = note(
    '모든 도구에 적용돼요. 한 손으로 표시점을 옮기고 다른 손으로 그리기, 선택 또는 배치 버튼을 누르세요.',
  )
  return (
    toggle + `<div class="finger-settings">${row(direction + button)}${offset}${status}${help}</div>`
  )
}
