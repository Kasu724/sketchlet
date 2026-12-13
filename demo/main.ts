import { registerSketchlet } from 'sketchlet'
import type { SketchDocument, SketchletCanvas } from 'sketchlet'
import './style.css'

const compact = new URLSearchParams(location.search).has('compact')
if (!compact) {
  document.body.classList.add('studio-page')
  document.querySelector('sketchlet-canvas')!.setAttribute('workspace', 'studio')
  document.querySelector('.site-header')!.append(document.querySelector('.host-bar')!)
}
registerSketchlet()

const pad = document.querySelector<SketchletCanvas>('sketchlet-canvas')!
const lockButton = document.querySelector<HTMLButtonElement>('#lock-toggle')!
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!
const downloadButton = document.querySelector<HTMLButtonElement>('#download')!
const hostState = document.querySelector<HTMLElement>('#host-state')!
const changeState = document.querySelector<HTMLElement>('#change-state')!
const actionStatus = document.querySelector<HTMLElement>('#action-status')!
const stateDot = document.querySelector<HTMLElement>('#state-dot')!

pad.addEventListener('sketchlet-change', ({ detail }) => {
  changeState.textContent = detail.empty
    ? 'Canvas is empty'
    : 'Drawing has marks'
})

lockButton.addEventListener('click', () => {
  const locked = lockButton.getAttribute('aria-pressed') !== 'true'
  pad.setDisabled(locked)
  lockButton.setAttribute('aria-pressed', String(locked))
  lockButton.textContent = locked ? 'Unlock canvas' : 'Lock canvas'
  hostState.textContent = locked ? 'Canvas is locked' : 'Canvas is ready'
  stateDot.classList.toggle('is-locked', locked)
  actionStatus.textContent = locked
    ? 'Drawing is paused. Unlock the canvas to continue.'
    : 'Drawing is ready to continue.'
})

resetButton.addEventListener('click', () => {
  const emptyDocument: SketchDocument = {
    version: 1,
    width: 1200,
    height: 900,
    operations: [],
  }
  pad.loadDocument(emptyDocument)
  actionStatus.textContent = pad.disabled ? 'Canvas reset. Drawing is locked.' : 'Canvas reset.'
})

downloadButton.addEventListener('click', async () => {
  downloadButton.disabled = true
  actionStatus.textContent = 'Preparing your PNG…'
  try {
    const png = await pad.exportPng()
    const url = URL.createObjectURL(png)
    const link = document.createElement('a')
    link.href = url
    link.download = 'sketchlet-drawing.png'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    actionStatus.textContent = 'PNG download started.'
  } catch {
    actionStatus.textContent = 'PNG export failed. Please try again.'
  } finally {
    downloadButton.disabled = false
  }
})
