import type { SketchletCanvas } from '../contract.js'

export function createView(root: ShadowRoot, host: SketchletCanvas) {
  root.innerHTML = `
    <style>
      :host {display:block}
      canvas {display:block;width:100%;aspect-ratio:4/3;outline:1px solid #ccc;touch-action:none}
    </style>
    <canvas tabindex="0" width="4" height="3"></canvas>`
  const canvas = root.querySelector('canvas')!
  return {
    canvas,
    sync(_empty: boolean, _canUndo: boolean) {
      canvas.setAttribute('aria-label', host.label)
      canvas.setAttribute('aria-disabled', String(host.disabled))
    },
  }
}
