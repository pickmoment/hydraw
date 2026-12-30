import { partAt, rewriteGuides } from '../scene/part-groups.js'
import { layerEditable } from '../scene/hierarchy.js'
import { previewNodeReduction } from '../scene/path-operations.js'
import { targets, alignEndpoints, nearestDivider } from '../geometry/divider-snap.js'
import { gapBridges } from '../geometry/gaps.js'
import {
  splitGuide,
  redrawGuide,
  extendGuide,
  crossedGuides,
  redundantGuides,
} from '../geometry/sketch-edit.js'
import { dist, mid } from './coordinates.js'
import { pos } from '../geometry/common.js'
import { escape as esc } from '../shared/escape.js'

export function sketchToolsGuide(s, px) {
  const task = s.sketchTask
  if (!task) return ''
  const circle = (p, color, r, tag) =>
    '<circle data-sketch-' +
    tag +
    '="" cx="' +
    p.x +
    '" cy="' +
    p.y +
    '" r="' +
    r * px +
    '" fill="' +
    color +
    '" stroke="white" stroke-width="' +
    1.5 * px +
    '"/>'
  const line = (d, color, w) =>
    '<path d="' +
    esc(d) +
    '" stroke="' +
    color +
    '" stroke-width="' +
    w * px +
    '" stroke-linecap="round" fill="none"/>'
  let html = ''
  if (task.mode === 'gaps') {
    for (const p of task.loose) html += circle(p, '#d83c43', 4, 'open')
    for (const { a, b, bridge } of task.bridges) {
      html +=
        line(bridge, '#139869', 4) + circle(a, '#f48117', 5, 'gap') + circle(b, '#f48117', 5, 'gap')
    }
  }
  if (task.mode === 'extend') {
    const { nodes } = s.dividerEdit.contour
    for (const p of [nodes[0], nodes.at(-1)]) html += circle(p, '#129565', 8, 'end')
  }
  if (task.points?.length > 1) html += line('M' + task.points.map(pos).join('L'), '#5865db', 2)
  if (task.cut) html += circle(task.cut, '#ef6736', 6, 'split')
  if (task.changes)
    for (const [i, paths] of task.changes) {
      if (!paths.length) html += line(s.currentLayer.dividers[i], '#df4844', 4)
      for (const d of paths) html += line(d, '#129565', 3.5)
    }
  return html
}

export function createSketchTools(
  s,
  { commit, panels, overlay, notify, open, close, clear, editDivider },
) {
  function valid(task) {
    return (
      s.sketching &&
      s.showDividers &&
      task?.layer === s.currentLayer &&
      task.paths === task.layer.dividers &&
      layerEditable(task.layer)
    )
  }
  function refresh() {
    overlay()
    panels()
  }
  function done() {
    clear()
    refresh()
  }
  function begin(mode, keepOpen = false) {
    const layer = s.currentLayer
    if (!layerEditable(layer) || !s.showDividers || !layer.dividers?.length) return
    const edit = s.dividerEdit
    if (!['sweep', 'gaps'].includes(mode) && (!edit || edit.layer !== layer)) return
    const task = { mode, layer, paths: layer.dividers }
    if (mode === 'sweep' || mode === 'gaps') clear()
    if (mode === 'sweep') {
      task.indices = new Set()
      task.items = new Map()
    }
    if (mode === 'gaps') {
      task.loose = []
      task.bridges = [...gapBridges(layer.dividers, s.sketchGap, undefined, s.doc, task.loose)]
    }
    s.sketchTask = task
    if (!keepOpen && !document.querySelector('#inspector').offsetWidth) close()
    refresh()
  }
  function apply(task, changes) {
    if (!valid(task) || !changes?.size) return
    rewriteGuides(task.layer, changes)
    clear()
    commit()
    panels()
  }
  function bridge(task, bridges) {
    if (!valid(task) || !bridges.length) return
    task.layer.dividers = task.paths.concat(bridges.map((g) => g.bridge))
    commit()
    if (bridges.length < task.bridges.length) begin('gaps')
    else done()
    notify('틈 ' + bridges.length + '곳을 연결했어요.')
  }
  function cleanup(task, kind) {
    const { paths, indices } = task
    const changes = new Map()
    if (kind === 'reduce') {
      const items = Array.from(indices, (index) => {
        if (!task.items.has(index)) task.items.set(index, { index, d: paths[index] })
        return task.items.get(index)
      })
      const plan = previewNodeReduction(s, items)
      for (const { item, d } of plan.edits) changes.set(item.index, [d])
      task.count = plan.before + '개 → ' + plan.after + '개'
    } else if (kind === 'align') {
      const result = alignEndpoints(paths, indices, 9 / s.view.s)
      for (const i of indices) if (result.paths[i] !== paths[i]) changes.set(i, [result.paths[i]])
    } else {
      for (const [i] of redundantGuides(paths, indices, s.shortGuide)) changes.set(i, [])
    }
    task.kind = kind
    task.changes = changes
    if (!changes.size) notify('현재 설정에서 바뀌는 선이 없어요.')
    refresh()
  }
  function action(name) {
    const edit = s.dividerEdit,
      layer = s.currentLayer,
      task = s.sketchTask
    if (name === 'done') return done()
    if (!s.sketching || !layerEditable(layer) || !s.showDividers || (task && !valid(task))) return done()
    if (name === 'settings') {
      if (!document.querySelector('#inspector').offsetWidth || (s.panel && s.panel !== 'tool'))
        open('tool')
      const section = document.querySelector('[data-sketch-tools], [data-simplify]')
      section?.scrollIntoView({ block: 'nearest' })
      section?.querySelector('input[type=range]')?.focus({ preventScroll: true })
      return
    }
    if (name === 'refresh') {
      if (task?.mode === 'gaps') begin('gaps', true)
      else if (task?.kind) cleanup(task, task.kind)
      return
    }
    if (name === 'apply')
      return task.mode === 'gaps' ? bridge(task, task.bridges) : apply(task, task.changes)
    if (name === 'back') {
      task.kind = task.changes = null
      refresh()
      return
    }
    if (['align', 'reduce', 'clean'].includes(name)) return cleanup(task, name)
    if (name === 'remove' || name === 'copy') {
      if (edit?.layer !== layer) return
      const index = edit.index
      clear()
      if (name === 'remove') rewriteGuides(layer, new Map([[index, []]]))
      else {
        const path = targets(layer.dividers)[index].clone({ insert: false })
        const delta = 16 / s.view.s
        path.translate([delta, delta])
        layer.dividers = layer.dividers.concat(path.pathData)
        s.dividerEdit = editDivider(layer, layer.dividers.length - 1)
      }
      commit()
      panels()
      return
    }
    begin(name)
  }
  function down(drag) {
    const task = s.sketchTask
    if (!valid(task)) return done()
    const radius = drag.tolerance / s.view.s
    const { mode, paths } = task
    if (mode === 'sweep') {
      task.changes = task.kind = null
      const hit = nearestDivider(paths, drag.p, radius)
      drag.selected = task.indices.has(hit?.index)
      if (hit) task.indices.add(hit.index)
      drag.hit = hit?.index
    }
    if (mode === 'extend') {
      const { nodes } = s.dividerEdit.contour
      const side = dist(drag.p, nodes[0]) < dist(drag.p, nodes.at(-1)) ? 0 : -1
      if (dist(drag.p, nodes.at(side)) > radius * 1.4) return notify('초록색 끝점에서 시작하세요.')
      drag.side = side
      drag.p = nodes.at(side)
    }
    if (mode === 'redraw' || mode === 'split') {
      const path = targets(paths)[s.dividerEdit.index]
      if (path.getNearestLocation([drag.p.x, drag.p.y]).distance > radius)
        return notify('선택한 선 위에서 시작하세요.')
    }
    task.points = [drag.p]
    overlay()
    return { ...drag, task, radius }
  }
  function move(drag, p) {
    const { task, radius } = drag
    if (task !== s.sketchTask || !valid(task)) return
    const { mode, paths, points } = task
    const last = points.at(-1)
    const tolerance = 1 / s.view.s
    if (mode === 'split') {
      const loc = targets(paths)[s.dividerEdit.index].getNearestLocation([p.x, p.y])
      task.cut = loc.distance <= radius ? loc.point : null
    } else if (mode !== 'gaps' && dist(last, p) >= tolerance) {
      points.push(p)
      if (mode === 'sweep') {
        for (const i of crossedGuides(paths, last, p, 4 * tolerance)) task.indices.add(i)
      } else {
        const index = s.dividerEdit.index
        if (mode === 'extend') {
          const result = extendGuide(paths, index, drag.side, points, {
            radius: s.snapDividers ? radius : 0,
            tolerance,
            smooth: s.smoothJoin,
            canMerge: (i) => partAt(task.layer, i) === partAt(task.layer, index),
          })
          task.changes = result?.changes
          s.dividerSnapPoint = result?.target
        } else {
          const d = redrawGuide(targets(paths)[index], points, radius, tolerance)
          task.changes = d ? new Map([[index, [d]]]) : null
        }
      }
    }
    overlay()
  }
  function up(drag, p) {
    const { task, radius } = drag
    if (task !== s.sketchTask || !valid(task)) return done()
    move(drag, p)
    const { mode, paths } = task
    s.dividerSnapPoint = null
    const tap = task.points.length < 3 && dist(drag.p, p) * s.view.s < 3
    task.points = null
    if (mode === 'gaps') {
      const nearest = (q) =>
        task.bridges
          .map((g) => ({ g, d: Math.min(dist(g.a, q), dist(g.b, q), dist(mid(g.a, g.b), q)) }))
          .filter((x) => x.d <= radius)
          .sort((a, b) => a.d - b.d)[0]?.g
      const gap = nearest(p)
      if (gap && nearest(drag.p) === gap) return bridge(task, [gap])
      return
    }
    if (mode === 'sweep') {
      if (tap && drag.selected) task.indices.delete(drag.hit)
      refresh()
      return
    }
    if (mode === 'split') {
      const index = s.dividerEdit.index
      const pieces = splitGuide(targets(paths)[index], p, radius)
      if (pieces) return apply(task, new Map([[index, pieces]]))
      task.cut = null
      notify('선의 끝에서 조금 떨어진 곳을 눌러 주세요.')
    } else if (task.changes) return apply(task, task.changes)
    else
      notify(mode === 'extend' ? '끝점에서 바깥으로 그려 주세요.' : '같은 선 위에서 시작하고 끝내세요.')
    overlay()
  }
  return { action, down, move, up }
}
