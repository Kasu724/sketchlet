import { createElementClass } from './element/index.js'

export type {
  ChangeDetail, ExportOptions, Operation, Sample, SketchDocument, SketchletCanvas, Stroke, Tool,
} from './contract.js'

/** Call in the browser. Importing the module alone is safe on the server. */
export function registerSketchlet(): void {
  if (!customElements.get('sketchlet-canvas')) {
    customElements.define('sketchlet-canvas', createElementClass())
  }
}
