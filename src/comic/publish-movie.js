import { encodeMovie, webmType, saveVideo } from '../movie/encoding.js'

// A comic records the layer stack, not the time each element was created.
// Reveal from back to front in each panel, holding on each finished page.
export function comicMovie(book, jobs, speed) {
  let duration = 0
  let tallest = 0
  const clips = jobs.map(({ index }) => {
    const page = book.pages[index]
    tallest = Math.max(tallest, page.height)
    const count = page.panels.reduce((sum, panel) => sum + panel.items.length, 0)
    const start = duration
    const reveal = Math.min(count * 320, 10000) / speed
    duration += reveal + 1400 / speed
    return { index, count, start, reveal }
  })
  const scale = Math.min(1, 1080 / book.width, 1920 / tallest)
  return {
    width: Math.ceil((book.width * scale) / 2) * 2,
    height: Math.ceil((tallest * scale) / 2) * 2,
    scale,
    duration,
    frameAt(time) {
      const { index, count, start, reveal } = clips.findLast((clip) => time >= clip.start)
      const visible = reveal ? Math.min(count, Math.floor(((time - start) * count) / reveal)) : 0
      return { index, visible }
    },
  }
}

export async function saveComicMovie(book, movie, renderProgress, signal, progress) {
  const canvas = document.createElement('canvas')
  canvas.width = movie.width
  canvas.height = movie.height
  const ctx = canvas.getContext('2d')
  let previous, image
  function paint({ index, visible }) {
    if (previous?.index !== index || previous.visible !== visible) {
      image = renderProgress(index, visible, movie.scale)
      previous = { index, visible }
    }
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(
      image,
      Math.floor((canvas.width - image.width) / 2),
      Math.floor((canvas.height - image.height) / 2),
    )
  }
  const result = await encodeMovie(canvas, paint, movie, webmType(canvas), signal, progress)
  if (signal.aborted) return
  if (!result) throw new Error('WebM 저장을 지원하지 않아요.')
  saveVideo(result.parts, result.type, book.title)
}
