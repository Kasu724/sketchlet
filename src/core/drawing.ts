import { corners, maskBounds, packMask, unpackMask, type Box, type Quad } from './region.js'
import { warpMask } from './warp.js'
import { maxOperations, maxSamples, surface } from '../contract.js'
import type { BrushMotion, ExportOptions, Sample, SketchDocument } from '../contract.js'
import { correctStroke, usesMotion, writeLiveMotion } from './detail.js'
import { readExportOptions, renderPng } from './export.js'
import { hasAdvancedStroke, hexColor, readBrush, readDocument, snapshot, supportsPressure, TipBudget, TipTable, variesPressure, writeLiveSample } from './model.js'
import type { Brush, PackedRegion, PackedFill, PackedOperation, PackedStroke } from './model.js'
import { Compositor } from './compositor.js'
import { LayerStack, readLayer, type LayerEdit } from './layers.js'
import { Renderer, resizeCanvas } from './render.js'

export class Drawing {
  readonly #renderer?: Compositor
  #stack = new LayerStack()
  readonly #redoStack: PackedOperation[] = []
  #operations: PackedOperation[] = []
  #sampleCount = 0
  #brushCount = 0
  #fillCount = 0
  #areaCount = 0
  #advancedCount = 0
  #regionCount = 0
  #selection?: Uint8Array
  #bounds?: Box
  #clip?: Uint32Array
  #transform?: { mask: Uint8Array; box: Box; runs: Uint32Array; quad?: Quad }
  #selectionGeneration = 0
  readonly #transformedSelections = new WeakMap<PackedRegion, number>()

  get selection() { return this.#selection }
  get selectionBounds() { return this.#bounds }
  select(mask?: Uint8Array) {
    this.#selectionGeneration++
    this.#setMask(mask)
  }

  #setMask(mask?: Uint8Array) {
    this.#bounds = mask && maskBounds(mask)
    this.#selection = this.#bounds ? mask : undefined
    this.#clip = undefined
  }

  #selectionRuns() {
    if (this.#selection) this.#clip ??= packMask(this.#selection, maxSamples)
    return this.#clip
  }

  #remaining() {
    return maxSamples - this.#sampleCount - (this.#active?.clip?.length ?? 0) / 3
  }

  get canTransform() {
    return !this.#active && !this.full && (!!this.#selection || this.#stack.hasInk) &&
      this.#stack.writable && !this.#stack.current.alphaLock
  }

  beginTransform() {
    if (!this.canTransform || this.#transform) return
    const mask = this.#selection ?? new Uint8Array(surface.width * surface.height).fill(255)
    const box = this.#bounds ?? { x: 0, y: 0, ...surface }
    const runs = this.#selectionRuns() ?? packMask(mask, this.#remaining())
    if (!runs || runs.length / 3 > this.#remaining()) return
    this.#transform = { mask, box, runs }
    return box
  }

  previewTransform(quad: Quad) {
    const t = this.#transform
    if (!t) return
    t.quad = quad
    if (this.#stack.hasInk) this.#renderer?.transform(this.#stack, t.mask, t.box, quad)
  }

  finishTransform(quad?: Quad) {
    const t = this.#transform
    if (!t) return false
    this.#transform = undefined
    if (quad && quad.every(p => p.every(n => Number.isFinite(n) && Math.abs(n) <= 1e6)) &&
      corners(t.box).some(([x, y], i) => x !== quad[i][0] || y !== quad[i][1])) {
      const operation: PackedRegion = { type: 'region', action: 'transform', runs: t.runs, quad }
      const changed = this.#stack.hasInk && this.#region(operation)
      if (this.#selection && (changed || !this.#stack.hasInk)) {
        this.#transformedSelections.set(operation, this.#selectionGeneration)
        this.#setMask(warpMask(t.mask, t.box, quad))
      }
      if (changed) return true
    }
    this.#renderer?.present()
    return false
  }

  editSelection(action: 'erase' | 'cut' | 'copy', outside = false) {
    if (!this.#selection || this.#transform) return false
    const runs = outside ? packMask(this.#selection.map(a => 255 - a), this.#remaining()) : this.#selectionRuns()
    return !!runs && this.#region({ type: 'region', action, runs })
  }

  #region(edit: PackedRegion) {
    if (this.#active || this.full || edit.runs.length / 3 > this.#remaining()) return false
    if (this.#stack.active !== 1) edit.layer = this.#stack.active
    if (!this.#stack.apply(edit)) return false
    this.#redoStack.length = 0
    this.#operations.push(edit)
    this.#count(edit, 1)
    this.#renderer?.replay(this.#stack)
    return true
  }
  #tips = new TipBudget()
  #active?: PackedStroke
  #minPressure = 0
  #maxPressure = 0

  constructor(private readonly canvas: HTMLCanvasElement, thumbnails = false) {
    const context = canvas.getContext('2d')
    if (context) this.#renderer = new Compositor(context, thumbnails)
  }

  get empty(): boolean {
    return this.#stack.empty && this.#active?.tool !== 'pen'
  }

  get stack() { return this.#stack }
  preview(id: number) { return this.#renderer?.preview(id) ?? '' }
  previewOpacity(value?: number) {
    if (!this.#active && !this.#transform) this.#renderer?.previewOpacity(this.#stack, value)
  }

  editLayer(edit: LayerEdit) {
    if (this.#active || !this.#stack.marks.has(edit.id)) return false
    if (edit.action === 'select') {
      if (this.#stack.active === edit.id) return false
      this.#stack.active = edit.id
    } else {
      if (this.#operations.length >= maxOperations) return false
      const operation = readLayer(edit)
      if (!this.#stack.apply(operation)) return false
      this.#redoStack.length = 0
      this.#operations.push(operation)
    }
    this.#renderer?.replay(this.#stack)
    return true
  }

  #target() {
    return {
      ...(this.#stack.active !== 1 && { layer: this.#stack.active }),
      ...(this.#stack.current.alphaLock && { alphaLock: true as const }),
    }
  }

  get version(): SketchDocument['version'] {
    if (this.#regionCount || this.#active?.clip) return 7
    if (this.#stack.edited) return 6
    if (this.#advancedCount || (this.#active && hasAdvancedStroke(this.#active))) return 5
    if (this.#areaCount) return 4
    if (this.#fillCount) return 3
    return this.#brushCount || this.#active?.brush ? 2 : 1
  }

  get canUndo(): boolean {
    return this.#operations.length > 0 || this.#active !== undefined
  }

  get canRedo(): boolean {
    return this.#redoStack.length > 0
  }

  get canClear(): boolean {
    return this.#stack.writable && !this.#stack.current.alphaLock && (this.#stack.hasInk || this.#active?.tool === 'pen')
      && this.#operations.length + Number(!!this.#active) < maxOperations
  }

  get full(): boolean {
    return !this.#active && (this.#operations.length >= maxOperations || this.#sampleCount >= maxSamples)
  }

  resize(width: number, height: number): void {
    if (width === this.canvas.width && height === this.canvas.height) return
    resizeCanvas(this.canvas, width, height)
    this.#renderer?.replay(this.#stack, this.#active, true, true)
    if (this.#transform?.quad) this.previewTransform(this.#transform.quad)
  }

  begin(brush: Brush, sample: Sample, motion?: BrushMotion): boolean {
    const erasing = brush.tool === 'eraser' || brush.brush?.detail?.blend === 'destination-out'
    if (this.#active || this.full || !this.#stack.writable
      || (erasing && (!this.#stack.hasInk || this.#stack.current.alphaLock))
      || (this.#stack.current.alphaLock && !this.#stack.hasInk)) {
      return false
    }

    const clip = this.#selectionRuns()
    const remaining = this.#remaining() - (clip?.length ?? 0) / 3
    if (this.#transform || remaining < 1 || (this.#selection && !clip)) return false
    const settings = readBrush(brush.tool, brush.size, brush.color, brush.brush)
    if (!settings || !this.#tips.addBrush(settings.brush)) return false
    const samples = new Float32Array(Math.min(16, remaining) * 3)
    writeLiveSample(samples, 0, sample)
    this.#minPressure = this.#maxPressure = samples[2]
    const stroke: PackedStroke = { type: 'stroke', ...(clip && { clip }), ...this.#target(), ...settings, samples, used: 3, pressureSensitive: false }
    if (usesMotion(stroke.brush?.detail)) {
      stroke.motion = new Float32Array(samples.length)
      writeLiveMotion(stroke.motion, 0, motion)
    }
    if (stroke.brush && stroke.brush.seed === undefined && hasAdvancedStroke(stroke)) {
      stroke.brush.seed = Math.floor(Math.random() * 2 ** 32)
    }
    this.#redoStack.length = 0
    this.#active = stroke
    this.#renderer?.brush.start(stroke)
    this.#renderer?.present()
    return true
  }

  // Commit the entire figure or none of it. Preview geometry lives outside
  // the document, so pointer motion never fills the undo stack.
  figure(points: Sample[], color: string, size: number, opacity: number, fill: boolean): boolean {
    if (!this.#stack.writable || (this.#stack.current.alphaLock && !this.#stack.hasInk) ||
      this.#active || this.full || this.#sampleCount + points.length > maxSamples || points.length < (fill ? 3 : 2)) return false
    const clip = this.#selectionRuns()
    if (this.#transform || (this.#selection && !clip) || points.length + (clip?.length ?? 0) / 3 > this.#remaining()) return false
    const settings = readBrush('pen', size, color, {
      opacity, flow: 100, hardness: 100, roundness: 100, spacing: 10, angle: 0, pressure: false,
    })
    if (!settings) return false
    const samples = new Float32Array(points.length * 3)
    points.forEach((point, i) => writeLiveSample(samples, i * 3, point))
    const stroke: PackedStroke = {
      type: 'stroke', ...(clip && { clip }), ...this.#target(), ...settings, samples, used: samples.length, pressureSensitive: false,
      ...(fill && { fill: true }),
    }
    this.#renderer?.brush.complete(stroke)
    this.#renderer?.present(true)
    this.#redoStack.length = 0
    this.#record(stroke)
    return true
  }

  // Always sample the same intrinsic grid, independent of the viewport and DPR.
  pixels(): Uint8ClampedArray {
    const sheet = this.canvas.ownerDocument.createElement('canvas')
    const { width, height } = surface
    try {
      resizeCanvas(sheet, width, height)
      const context = sheet.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('Could not read the drawing for fill')
      new Renderer(context).replay(this.#stack.marks.get(this.#stack.active)!)
      return context.getImageData(0, 0, width, height).data
    } finally {
      resizeCanvas(sheet, 0, 0)
    }
  }

  area(mask: Uint8Array, color: string, opacity: number): boolean {
    if (!this.#stack.writable || (this.#stack.current.alphaLock && !this.#stack.hasInk) ||
      this.#active || this.full || !hexColor(color) || !(opacity >= 1 && opacity <= 100)
      || mask.length !== surface.width * surface.height) return false
    const selection = this.#selection
    if (selection && selection !== mask) mask = mask.map((a, i) => Math.round(a * selection[i] / 255))
    const runs = packMask(mask, this.#remaining())
    if (!runs || this.#transform) return false
    const area: PackedFill = { type: 'fill', ...this.#target(), color, opacity, runs }
    this.#renderer?.brush.area(area)
    this.#renderer?.present(true)
    this.#redoStack.length = 0
    this.#record(area)
    return true
  }

  append(sample: Sample, motion?: BrushMotion): boolean {
    const stroke = this.#active
    if (!stroke) return false
    const offset = stroke.used
    const nextLength = offset + 3
    const limit = this.#remaining() * 3
    if (nextLength > limit) return false
    if (nextLength > stroke.samples.length) {
      const expanded = new Float32Array(Math.min(limit, stroke.samples.length * 2))
      expanded.set(stroke.samples)
      stroke.samples = expanded
      if (stroke.motion) {
        const expandedMotion = new Float32Array(expanded.length)
        expandedMotion.set(stroke.motion)
        stroke.motion = expandedMotion
      }
    }
    writeLiveSample(stroke.samples, offset, sample)
    if (stroke.motion) writeLiveMotion(stroke.motion, offset, motion)
    stroke.used = nextLength

    if (supportsPressure(stroke) && !stroke.pressureSensitive) {
      const pressure = stroke.samples[offset + 2]
      this.#minPressure = Math.min(this.#minPressure, pressure)
      this.#maxPressure = Math.max(this.#maxPressure, pressure)
      if (variesPressure(this.#minPressure, this.#maxPressure)) {
        stroke.pressureSensitive = true
        // Earlier marks now have different widths. Apply the transition once per stroke.
        this.#renderer?.replay(this.#stack, stroke, false, true)
        return true
      }
    }

    this.#renderer?.brush.extend(stroke)
    this.#renderer?.present()
    return true
  }

  finish(): boolean {
    const stroke = this.#active
    if (!stroke) return false
    if (stroke.samples.length !== stroke.used) stroke.samples = stroke.samples.slice(0, stroke.used)
    if (stroke.motion && stroke.motion.length !== stroke.used) stroke.motion = stroke.motion.slice(0, stroke.used)
    const detail = stroke.brush?.detail
    if (detail?.postCorrection) correctStroke(stroke.samples, detail.postCorrection)
    this.#record(stroke)
    this.#active = undefined
    if (detail?.taperStart || detail?.taperEnd || detail?.postCorrection) this.#renderer?.replay(this.#stack)
    else {
      this.#renderer?.brush.finish()
      this.#renderer?.present(true)
    }
    return true
  }

  undo(): boolean {
    this.finish()
    const removed = this.#operations.pop()
    if (!removed) return false

    if (removed.type === 'region' && this.#transformedSelections.get(removed) === this.#selectionGeneration) {
      this.#setMask(unpackMask(removed.runs))
    }
    this.#count(removed, -1)
    if (removed.type === 'stroke') this.#tips.deleteBrush(removed.brush)
    this.#redoStack.push(removed)
    const stack = new LayerStack(this.#stack.startsWithPaper)
    for (const operation of this.#operations) stack.apply(operation)
    const focus = removed.type !== 'layer' ? removed.layer ?? 1
      : removed.action === 'set' && removed.key === 'visible' ? this.#stack.active : removed.id
    if (stack.marks.has(focus)) stack.active = focus
    this.#stack = stack
    this.#renderer?.replay(this.#stack)
    return true
  }

  redo(): boolean {
    const operation = this.#redoStack.at(-1)
    if (!operation || (operation.type === 'stroke' && !this.#tips.addBrush(operation.brush))) return false

    // Redo restores a suffix of the same bounded history. New edits discard it.
    this.#redoStack.pop()
    if (operation.type === 'region' && operation.quad && this.#transformedSelections.get(operation) === this.#selectionGeneration) {
      const mask = unpackMask(operation.runs)
      this.#setMask(warpMask(mask, maskBounds(mask)!, operation.quad))
    }
    this.#record(operation)
    this.#renderer?.replay(this.#stack)
    return true
  }

  clear(): boolean {
    this.finish()
    if (!this.canClear) return false
    this.#redoStack.length = 0
    this.#record({ type: 'clear', ...this.#target() })
    this.#renderer?.replay(this.#stack)
    return true
  }

  #record(operation: PackedOperation): void {
    this.#stack.apply(operation)
    this.#operations.push(operation)
    this.#count(operation, 1)
  }

  #count(operation: PackedOperation, change: 1 | -1): void {
    const runs = operation.type === 'region' ? operation.runs : operation.type === 'stroke' ? operation.clip : undefined
    if (runs) {
      this.#sampleCount += change * runs.length / 3
      this.#regionCount += change
    }
    if (operation.type === 'fill') {
      this.#sampleCount += change * operation.runs.length / 3
      this.#areaCount += change
      return
    }
    if (operation.type === 'stroke') {
      this.#sampleCount += change * operation.used / 3
      if (operation.brush) this.#brushCount += change
      if (operation.fill) this.#fillCount += change
      if (hasAdvancedStroke(operation)) this.#advancedCount += change
    }
  }

  getDocument(): SketchDocument {
    const table = new TipTable()
    const operations = this.#operations.map(operation => snapshot(operation, table))
    if (this.#active) operations.push(snapshot(this.#active, table))
    return {
      version: this.version, ...surface, operations,
      ...((this.#stack.startsWithPaper || !operations.length) && { paper: this.#stack.startsWithPaper }),
      ...(this.#stack.edited && { activeLayer: this.#stack.active }),
      ...(table.tips.length && { tips: table.tips }),
    }
  }

  loadDocument(value: unknown): void {
    const { operations, sampleCount, stack, brushCount, fillCount, areaCount, advancedCount, tips } = readDocument(value)
    this.#redoStack.length = 0
    this.select()
    this.#transform = undefined
    this.#regionCount = operations.filter(op => op.type === 'region' || (op.type === 'stroke' && op.clip)).length
    this.#operations = operations
    this.#sampleCount = sampleCount
    this.#stack = stack
    this.#brushCount = brushCount
    this.#fillCount = fillCount
    this.#areaCount = areaCount
    this.#advancedCount = advancedCount
    this.#tips = tips
    this.#active = undefined
    this.#renderer?.replay(stack)
  }

  async exportPng(options: ExportOptions = {}): Promise<Blob> {
    const output = readExportOptions(options)
    return renderPng(this.canvas.ownerDocument, this.#stack, this.#active, output)
  }
}
