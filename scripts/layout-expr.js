(() => {
  const r = (el) => {
    if (!el) return null
    const b = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return { cls: String(el.className).slice(0, 40), x: +b.x.toFixed(1), y: +b.y.toFixed(1),
      w: +b.width.toFixed(1), h: +b.height.toFixed(1), display: cs.display, position: cs.position,
      cssW: cs.width, cssH: cs.height, ar: cs.aspectRatio, flex: cs.flex, pad: cs.padding, box: cs.boxSizing }
  }
  const one = (s) => r(document.querySelector(s))
  return JSON.stringify({
    dpr: devicePixelRatio, vw: innerWidth, vh: innerHeight,
    overlay: one('.mushaf-full-overlay'),
    stage: one('.mushaf-full-stage'),
    spread: one('.mushaf-spread'),
    pages: [...document.querySelectorAll('.mushaf-spread-page')].map(r),
    qcf: [...document.querySelectorAll('.mushaf-spread-page > .qcf-page')].map(r),
    frames: [...document.querySelectorAll('.mushaf-spread-page .qcf-frame')].map(r)
  })
})()
