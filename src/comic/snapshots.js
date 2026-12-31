// Stroke points and frame outlines are normalized once and never edited in
// place. Resizing a panel changes its cell and item geometry, not those paths.
export function copyPanels(panels) {
  return panels.map((panel) => {
    const items = panel.items.map((item) =>
      item.variants ? { ...item, variants: { ...item.variants } } : { ...item },
    )
    const copy = { ...panel, cell: panel.cell.slice(), items }
    if (panel.background) copy.background = { ...panel.background }
    if (panel.notes) copy.notes = panel.notes.slice()
    return copy
  })
}

const copyPage = (page) => ({ ...page, panels: copyPanels(page.panels) })

export function bookSnapshots(book) {
  // Key by page identity so inserts, deletes and reordering keep existing copies.
  let copies = new WeakMap()
  return {
    invalidate() {
      copies = new WeakMap()
    },
    capture(changed) {
      if (changed) copies.delete(changed)
      const { assets, pages, shelf, ...fields } = book
      return {
        ...fields,
        // Shelf entries are copied on insertion and cloned before use.
        shelf: shelf.slice(),
        pages: pages.map((page) => {
          if (!copies.has(page)) copies.set(page, copyPage(page))
          return copies.get(page)
        }),
      }
    },
    restore(data) {
      Object.assign(book, data, {
        shelf: data.shelf.slice(),
        pages: data.pages.map((snapshot) => {
          const page = copyPage(snapshot)
          copies.set(page, snapshot)
          return page
        }),
      })
    },
  }
}
