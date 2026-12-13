export function createElementClass(): CustomElementConstructor {
  return class extends HTMLElement {
    constructor() {
      super()
      this.attachShadow({ mode: 'open' }).innerHTML = `
        <style>:host {display:block} canvas {display:block;width:100%;aspect-ratio:4/3;outline:1px solid #ccc}</style>
        <canvas width="1200" height="900" aria-label="Drawing canvas"></canvas>`
    }
  }
}
