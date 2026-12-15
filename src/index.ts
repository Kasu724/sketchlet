import type { ExportOptions } from './contract.js'
import { readExportOptions, renderPng } from './core/export.js'
import { readDocument } from './core/model.js'
import { createElementClass } from './element/index.js'

export type {
  AreaFill, BrushDetail, BrushMotion, BrushPreset, BrushSettings, BrushTip, ChangeDetail, ExportOptions, LayerChange, Operation, RegionEdit, Sample, SketchDocument, SketchletCanvas, Stroke, Tool,
} from './contract.js'

/** Export a saved sketch in the browser without creating a custom element. */
export async function exportDocumentPng(
  value: unknown,
  options: ExportOptions & { skipEmpty?: boolean } = {},
): Promise<Blob | null> {
  const output = readExportOptions(options)
  const { skipEmpty = false } = options
  if (typeof skipEmpty !== 'boolean') throw new TypeError('Sketchlet PNG skipEmpty must be a boolean')

  const { stack, penCount } = readDocument(value)
  if (skipEmpty && penCount === 0) return null
  return renderPng(document, stack, undefined, output, skipEmpty)
}

/** Call in the browser. Importing the module alone is safe on the server. */
export function registerSketchlet(): void {
  if (!customElements.get('sketchlet-canvas')) {
    customElements.define('sketchlet-canvas', createElementClass())
  }
}
