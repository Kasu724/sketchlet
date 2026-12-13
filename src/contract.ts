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
export interface Stroke {
  type: 'stroke'
  tool: Tool
  size: number
  color: string
  samples: Sample[]
}
export type Operation = Stroke | { type: 'clear' }
export interface SketchDocument {
  version: 1
  width: 1200
  height: 900
  operations: Operation[]
}
export interface ExportOptions {
  width?: number
  height?: number
  background?: 'transparent' | string
}
export interface ChangeDetail {
  version: 1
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
