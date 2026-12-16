import { registerSketchlet } from 'sketchlet'
import type { SketchDocument, SketchletCanvas } from 'sketchlet'

registerSketchlet()

const pad = document.querySelector<SketchletCanvas>('sketchlet-canvas')!
const lockButton = document.querySelector<HTMLButtonElement>('#lock-toggle')!
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!
const resetDialog = document.querySelector<HTMLDialogElement>('#reset-dialog')!
const confirmReset = document.querySelector<HTMLButtonElement>('#confirm-reset')!
const downloadButton = document.querySelector<HTMLButtonElement>('#download')!
const actionStatus = document.querySelector<HTMLElement>('#action-status')!

for (const button of [lockButton, resetButton, downloadButton]) button.disabled = false

lockButton.addEventListener('click', () => {
  const locked = lockButton.getAttribute('aria-pressed') !== 'true'
  pad.setDisabled(locked)
  lockButton.setAttribute('aria-pressed', String(locked))
  lockButton.textContent = locked ? 'Unlock canvas' : 'Lock canvas'
  actionStatus.textContent = locked
    ? 'Drawing is paused. Unlock the canvas to continue.'
    : 'Drawing is ready to continue.'
})

resetButton.addEventListener('click', () => {
  // Restore focus to the header on close, even in browsers that don't focus clicked buttons.
  resetButton.focus({ preventScroll: true })
  resetDialog.showModal()
})

resetDialog.addEventListener('submit', event => {
  if (event.submitter !== confirmReset) return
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
