export const surface = { width: 1200, height: 900 } as const
export const sizes = {
  pen: { min: 1, max: 48, initial: 6 },
  eraser: { min: 4, max: 120, initial: 36 },
} as const
export const palette = {
  Ink: '#202532', Blue: '#2855d9', Teal: '#00786e',
  Red: '#ce3649', Amber: '#dc8414', Violet: '#8246c7',
} as const
export const maxOperations = 10000
export const maxSamples = 1000000

export type Tool = 'pen' | 'eraser'
export type Sample = [x: number, y: number, pressure: number]
export interface BrushTip {
  width: number
  height: number
  /** Row-major 8-bit alpha, base64 encoded. Up to 256 by 256 pixels. */
  alpha: string
}
export interface BrushSettings {
  opacity: number
  flow: number
  hardness: number
  spacing: number
  roundness: number
  angle: number
  pressure: boolean
  tip?: BrushTip
}
export interface BrushPreset extends BrushSettings {
  name: string
  size: number
}
export interface Stroke {
  /** Solid, closed pen path (version 3). */
  fill?: true
  /** A tip index references the document’s shared alpha masks. */
  brush?: Omit<BrushSettings, 'tip'> & { tip?: number }
  type: 'stroke'
  tool: Tool
  size: number
  color: string
  samples: Sample[]
}
export interface AreaFill {
  type: 'fill'
  color: string
  opacity: number
  /** Ordered [pixel index, horizontal length, coverage] triples at 1200 × 900. */
  runs: number[]
}
export type Operation = Stroke | AreaFill | { type: 'clear' }
export interface SketchDocument {
  version: 1 | 2 | 3 | 4
  width: 1200
  height: 900
  operations: Operation[]
  tips?: BrushTip[]
}
export interface ExportOptions {
  width?: number
  height?: number
  background?: 'transparent' | string
}
export interface ChangeDetail {
  version: 1 | 2 | 3 | 4
  empty: boolean
  reason: 'stroke' | 'clear' | 'undo' | 'load'
}
export interface SketchletCanvas extends HTMLElement {
  label: string
  disabled: boolean
  tool: Tool
  color: string
  penSize: number
  eraserSize: number
  getDocument(): SketchDocument
  loadDocument(value: unknown): void
  undo(): boolean
  clear(): boolean
  setDisabled(disabled: boolean): void
  exportPng(options?: ExportOptions): Promise<Blob>
}
declare global {
  interface HTMLElementTagNameMap { 'sketchlet-canvas': SketchletCanvas }
  interface HTMLElementEventMap { 'sketchlet-change': CustomEvent<ChangeDetail> }
}
