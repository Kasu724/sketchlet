export const scrollStyles = `
.view-frame {
  display:grid; min-width:0; min-height:0; background:var(--base);
  --track:7px; --gutter:2px; grid-template:minmax(0,1fr) var(--track) / minmax(0,1fr) var(--track);
}
.scrollbar { display:flex; background:#303236; touch-action:none; min-width:0; min-height:0; cursor:default }
.scrollbar.y { flex-direction:column }
.scrollbar i { display:grid; place-items:center; flex:0 0 var(--track); background:var(--base); color:#b6bbc5 }
.scrollbar i::before { content:''; width:3px; height:3px; border:solid currentColor; border-width:1px 1px 0 0; transform:rotate(45deg) }
.scrollbar.y i::before { transform:rotate(135deg) }
.scrollbar i:first-child { transform:rotate(180deg) }
.scrollbar i:hover { background:#53565c; color:white }
.scrollbar span { flex:1; position:relative }
.scrollbar b { position:absolute; background:#666970; border-radius:8px; inset:var(--gutter) auto var(--gutter) 0; min-width:20px }
.scrollbar.y b { inset:0 var(--gutter) auto var(--gutter); min-width:0; min-height:20px }
.scrollbar b::before { content:''; position:absolute; inset:calc(-1 * var(--gutter)) 0 }
.scrollbar.y b::before { inset:0 calc(-1 * var(--gutter)) }
.scrollbar b:hover, .scrollbar b:active { background:#9297a1 }
.scrollbar:focus-visible { outline:0; box-shadow:inset 0 0 0 1px var(--blue) }
@media (pointer:coarse) { .view-frame { --track:12px; --gutter:3px } }
`

// The scroll position increases as the paper moves left or up.
export function scrollbar(frame: HTMLElement, axis: 'x' | 'y', pan: (offset: number) => void) {
  const horizontal = axis === 'x'
  const bar = document.createElement('div')
  bar.className = 'scrollbar ' + axis
  bar.tabIndex = 0
  bar.setAttribute('role', 'scrollbar')
  bar.setAttribute('aria-controls', 'drawing-view')
  bar.setAttribute('aria-label', horizontal ? 'Scroll canvas horizontally' : 'Scroll canvas vertically')
  bar.setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical')
  bar.innerHTML = '<i></i><span><b></b></span><i></i>'
  frame.append(bar)
  const track = bar.querySelector('span')!
  const thumb = bar.querySelector('b')!
  const dimension = horizontal ? 'width' : 'height'
  const start = horizontal ? 'left' : 'top'
  const point = (event: PointerEvent) => horizontal ? event.clientX : event.clientY
  let limit = 0, value = 0, page = 0
  let drag: { id: number; origin: number; scale: number; value: number } | undefined
  const step = 25

  bar.onkeydown = event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    const targets: Record<string, number> = {
      Home: limit, End: -limit, PageUp: value + page, PageDown: value - page,
      [horizontal ? 'ArrowLeft' : 'ArrowUp']: value + step,
      [horizontal ? 'ArrowRight' : 'ArrowDown']: value - step,
    }
    if (!Object.hasOwn(targets, event.key)) return
    event.preventDefault()
    pan(targets[event.key])
  }
  bar.onpointerdown = event => {
    if (event.button || !event.isPrimary || drag) return
    event.preventDefault()
    bar.focus({ preventScroll: true })
    if (event.target === bar.firstChild) return pan(value + step)
    if (event.target === bar.lastChild) return pan(value - step)
    const rect = thumb.getBoundingClientRect()
    if (event.target !== thumb) return pan(value + (point(event) < rect[start] ? page : -page))
    const travel = track.getBoundingClientRect()[dimension] - rect[dimension]
    if (travel <= 0) return
    bar.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, origin: point(event), scale: 2 * limit / travel, value }
  }
  bar.onpointermove = event => {
    if (drag?.id === event.pointerId) pan(drag.value - (point(event) - drag.origin) * drag.scale)
  }
  function cancel() {
    const id = drag?.id
    drag = undefined
    if (id !== undefined && bar.hasPointerCapture(id)) bar.releasePointerCapture(id)
  }
  bar.onlostpointercapture = bar.onpointercancel = bar.onpointerup = event => {
    if (event.pointerId === drag?.id) cancel()
  }
  return {
    cancel,
    sync(offset: number, max: number, extent: number) {
      limit = max
      value = offset
      page = extent
      const position = limit ? (limit - value) / (2 * limit) : .5
      const percent = position * 100 + '%'
      thumb.style[dimension] = 100 * extent / (2 * limit + extent || 1) + '%'
      thumb.style[start] = percent
      thumb.style.transform = (horizontal ? 'translateX(-' : 'translateY(-') + percent + ')'
      bar.setAttribute('aria-valuenow', String(Math.round(100 * position)))
    },
  }
}
