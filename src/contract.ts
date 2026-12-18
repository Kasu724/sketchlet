export const surface = { width: 1200, height: 900 } as const
export const sizes = {
  pen: { min: 1, max: 48, initial: 6 },
  eraser: { min: 4, max: 120, initial: 36 },
} as const
export const defaultColor = '#202532'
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
/** Sparse overrides, stored with a stroke when using the detail editor. */
export const detailDefaults = {
  minSize: 0, minPixel: false, screenSize: false, sizeRandom: 0, sizeTilt: 0, sizeSpeed: 0,
  pressureCurve: [0, 25, 50, 75, 100] as number[],
  opacityPressureCurve: [0, 25, 50, 75, 100] as number[],
  densityPressureCurve: [0, 25, 50, 75, 100] as number[],
  texturePressure: 0, texturePressureCurve: [0, 25, 50, 75, 100] as number[],
  thicknessPressure: 0, thicknessPressureCurve: [0, 25, 50, 75, 100] as number[],
  sizeTiltMax: 100, opacityTiltMax: 100,
  /** A mouse or touch stroke has no tilt reading, even when its preset uses tilt. */
  ignoreTilt: false,
  // Tilt input runs from upright to horizontal.
  sizeTiltCurve: [100, 75, 50, 25, 0] as number[],
  opacityTiltCurve: [100, 75, 50, 25, 0] as number[],
  densityTiltCurve: [100, 75, 50, 25, 0] as number[],
  opacityPressure: 0, opacityRandom: 0, opacityTilt: 0, opacitySpeed: 0,
  densityPressure: 0, densityTilt: 0, densitySpeed: 0, densityRandom: 0, densityGap: false,
  blend: 'source-over' as 'source-over' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity' | 'lighter' | 'destination-out' | 'destination-over' | 'compare-density',
  mixing: 'off' as 'off' | 'blend' | 'running' | 'blur', paint: 65, paintDensity: 100, stretch: 20,
  hue: 0, saturation: 0, brightness: 0, perStroke: false,
  aa: 'medium' as 'none' | 'weak' | 'medium' | 'strong',
  shape: 'round' as 'round' | 'square' | 'diamond' | 'material',
  angleMode: 'fixed' as 'fixed' | 'direction' | 'pen' | 'random', angleRandom: 0, flipX: false, flipY: false,
  spray: false, particleSize: 15, particles: 6, deviation: 50, particleAngle: 0,
  repeat: 'sequence' as 'sequence' | 'reverse' | 'alternate' | 'random', continuous: false,
  gapRandom: 0, ribbon: false, darkenTips: false,
  texture: 'none' as 'none' | 'paper' | 'canvas' | 'noise' | 'material',
  textureDensity: 50, textureScale: 100, textureAngle: 0, textureInvert: false, textureBrightness: 0, textureContrast: 0,
  textureMode: 'multiply' as 'multiply' | 'subtract' | 'overlay' | 'height', textureEach: false,
  dual: false, dualMode: 'multiply' as 'multiply' | 'add' | 'subtract' | 'darken',
  dualSize: 80, dualShape: 'round' as 'round' | 'square' | 'diamond' | 'material', dualHardness: 80,
  dualAngle: 0, dualRoundness: 100, dualFlow: 100, dualSpray: 0, dualSpacing: 10, dualTexture: 0,
  edge: 0, edgeOpacity: 60, edgeDarkness: 40, edgeBlur: 0,
  sharp: false, adjustSpeed: false, stabilizationMode: 'balanced' as 'balanced' | 'responsive' | 'steady',
  postCorrection: 0, taperStart: 0, taperEnd: 0, taperMin: 0, taperOpacity: false,
  antiOverflow: false, tolerance: 10, areaScale: 0,
}
/**
 * Response curves are either five legacy output percentages at quarter inputs or
 * flattened [input, output] percentages for 2–256 smooth control points.
 * Smooth points increase in input from 0 to 100, inclusive.
 */
export type BrushDetail = Partial<typeof detailDefaults>
export interface BrushMotion {
  /** Normalized tilt and speed, pen azimuth in signed degrees. */
  tilt: number
  speed: number
  azimuth: number
}
export interface BrushSettings {
  detail?: BrushDetail
  extraTips?: BrushTip[]
  textureTip?: BrushTip
  dualTip?: BrushTip
  seed?: number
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
  stabilization?: number
  importNotes?: string[]
  name: string
  size: number
}
export interface Stroke {
  /** Optional selection coverage spans, in the same format as AreaFill.runs. */
  clip?: number[]
  layer?: number
  /** Solid, closed pen path (version 3). */
  fill?: true
  /** A tip index references the document’s shared alpha masks. */
  brush?: Omit<BrushSettings, 'tip' | 'textureTip' | 'dualTip' | 'extraTips'> & { extraTips?: number[]; tip?: number; textureTip?: number; dualTip?: number }
  /** One flattened [tilt, speed, azimuth] triple per sample when motion is needed. */
  motion?: number[]
  type: 'stroke'
  tool: Tool
  size: number
  color: string
  samples: Sample[]
}
export interface AreaFill {
  layer?: number
  type: 'fill'
  color: string
  opacity: number
  /** Ordered [pixel index, horizontal length, coverage] triples at 1200 × 900. */
  runs: number[]
}
export type LayerChange = { type: 'layer'; id: number } & (
  { action: 'add' | 'remove' | 'up' | 'down' } |
  /** Final zero-based position counting from the bottom. */
  { action: 'move'; to: number } |
  { action: 'set'; key: 'visible' | 'locked' | 'alphaLock'; value: boolean } |
  { action: 'set'; key: 'name'; value: string } |
  { action: 'set'; key: 'opacity'; value: number }
)
export interface RegionEdit {
  type: 'region'
  layer?: number
  action: 'erase' | 'cut' | 'copy' | 'transform'
  runs: number[]
  /** Destination corners in sheet pixels, clockwise from top left, for transforms. */
  quad?: [[number, number], [number, number], [number, number], [number, number]]
}
export type Operation = Stroke | AreaFill | RegionEdit | { type: 'clear'; layer?: number } | LayerChange
export interface SketchDocument {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7
  /** Start the layer history with a white Paper layer (id 0) below Layer 1. */
  paper?: boolean
  activeLayer?: number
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
  version: SketchDocument['version']
  empty: boolean
  reason: 'stroke' | 'clear' | 'undo' | 'redo' | 'load' | 'layer'
}
export interface SketchletCanvas extends HTMLElement {
  label: string
  disabled: boolean
  /** Returning false locks user input until the host explicitly unlocks it. */
  inputGuard?: () => boolean
  tool: Tool
  color: string
  penSize: number
  eraserSize: number
  getDocument(): SketchDocument
  loadDocument(value: unknown): void
  newDocument(): void
  undo(): boolean
  redo(): boolean
  clear(): boolean
  setDisabled(disabled: boolean): void
  exportPng(options?: ExportOptions): Promise<Blob>
}
declare global {
  interface HTMLElementTagNameMap { 'sketchlet-canvas': SketchletCanvas }
  interface HTMLElementEventMap { 'sketchlet-change': CustomEvent<ChangeDetail> }
}
