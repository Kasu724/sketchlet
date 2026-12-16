import { detailDefaults, type BrushDetail } from '../contract.js'
import { maxCurvePoints } from '../core/curves.js'

export type SutValue = number | string | Uint8Array | null
export type SutRow = ReadonlyMap<string, SutValue>

// Layout and field meanings observed in exported sub tools:
// https://github.com/CanderFlower/brush-bridge/blob/main/docs/formats/csp.md
// https://github.com/sandyseacastle/brush-converters/blob/main/docs/csp-internals.md
const detailFields = [
  'BrushAtLeast1Pixel', 'BrushSizeSyncViewScale', 'BrushSizeEffector', 'BrushOpacityEffector',
  'BrushFlowEffector', 'BrushIntervalEffector', 'BrushThicknessEffector', 'BrushAdjustFlowByInterval',
  'CompositeMode', 'AntiAlias', 'BrushUseWaterColor', 'BrushMixColor', 'BrushMixAlpha', 'BrushMixColorExtension',
  'BrushChangePatternColor', 'BrushChangeStrokeColor', 'BrushHueChange', 'BrushSaturationChange',
  'BrushValueChange', 'BrushStrokeHueChange', 'BrushStrokeSaturationChange', 'BrushStrokeValueChange',
  'BrushRotationEffector', 'BrushRotationRandomScale', 'BrushUseSpray',
  'BrushSpraySize', 'BrushSpraySizeUnit', 'BrushSpraySizeSyncBrushSize', 'BrushSprayDensity',
  'BrushSprayBias', 'BrushRotationInSpray', 'BrushRotationEffectorInSpray', 'BrushRotationRandomInSpray',
  'BrushRibbon', 'BrushBlendPatternByDarken', 'BrushContinuousPlot', 'BrushPatternOrderType', 'BrushPatternOrderType2',
  'TextureImage', 'TextureDensity', 'TextureDensityEffector', 'TextureScale2', 'TextureRotate', 'TextureReverseDensity',
  'TextureBrightness', 'TextureContrast', 'TextureCompositeMode', 'TextureForPlot', 'TextureStressDensity',
  'UseDualBrush', 'DualBrushCompositeMode', 'ChangeRGBByDual', 'DualSize', 'DualSizeUnit', 'SyncDualBrushSize',
  'DualHardness', 'DualRotation', 'DualRotationEffector', 'DualVerticalThicknes', 'DualThickness', 'DualFlow',
  'DualUseSpray', 'DualSprayBias', 'DualInterval', 'DualAutoIntervalType', 'DualTextureImage', 'DualTextureDensity',
  'DualUsePatternImage', 'DualPatternImageArray', 'DualPatternReverseHorizontal', 'DualPatternReverseVertical',
  'BrushUseWaterEdge', 'BrushWaterEdgeRadius', 'BrushWaterEdgeRadiusUnit', 'BrushWaterEdgeAlphaPower',
  'BrushWaterEdgeValuePower', 'BrushWaterEdgeBlur', 'BrushWaterEdgeBlurUnit', 'BrushWaterEdgeAfterDrag',
  'Stickness', 'BrushUseRevision', 'BrushRevision', 'FlickerReductionBySpeed', 'BrushSharpenCorner',
  'BrushUseIn', 'BrushUseOut', 'BrushInLength', 'BrushOutLength', 'BrushInLengthUnit', 'BrushOutLengthUnit',
  'BrushInRatio', 'BrushOutRatio', 'BrushInOutType', 'BrushInOutTarget',
  'BrushEraseAllLayer', 'BrushUseVectorEraser', 'BrushUseReferLayer', 'FillColorMargin', 'FillUseExpand', 'FillExpandLength',
]
export const sutDetailFields = detailFields.map((field) => field.toLowerCase())

const pressure = 0x10
const tilt = 0x20
const velocity = 0x40
const directionOfLine = 0x40
const random = 0x80
const unitAt350Dpi = [1, 350 / 2.54, 350 / 25.4, 350, 350 / 72]

type Curve = number[] | 'invalid' | undefined
interface Effector {
  flags: number
  minimums: number[]
  pressureCurve: Curve
  tiltCurve: Curve
  tiltMaximum: number
  extraData: boolean
}
type NumericDetail = { [K in keyof BrushDetail]-?: NonNullable<BrushDetail[K]> extends number ? K : never }[keyof BrushDetail]

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function numeric(row: SutRow, field: string, fallback: number): number {
  const value = row.get(field.toLowerCase())
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function pixels(value: number, unit: number): number {
  return value * (unitAt350Dpi[unit] ?? 1)
}

export function signedAngle(value: number): number {
  return ((value % 360 + 540) % 360) - 180
}

export function automaticSpacing(interval: number): number {
  return [5, 10, 25][interval - 1] ?? 10
}

function pointsFrom(view: DataView, offset: number, length: number, reverse = false): Curve {
  if (!length) return
  if (length < 12 || length > view.byteLength - offset) return 'invalid'
  const count = view.getUint32(offset + 4)
  if (count < 2 || count > maxCurvePoints || view.getUint32(offset) !== 12 ||
    view.getUint32(offset + 8) !== 16 || 12 + 16 * count !== length) return 'invalid'
  const curve: number[] = []
  let previous = -1
  for (let i = 0; i < count; i++) {
    // CSP's tilt x-axis starts at horizontal. Sketchlet records upright as 0.
    const pointOffset = offset + 12 + 16 * (reverse ? count - 1 - i : i)
    const x = view.getFloat64(pointOffset)
    const y = view.getFloat64(pointOffset + 8)
    const input = 100 * (reverse ? 1 - x : x)
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1 || input <= previous) {
      return 'invalid'
    }
    curve.push(input, 100 * y)
    previous = input
  }
  // Extend the nearest response when a file leaves either endpoint out.
  if (curve[0] > 0) curve.unshift(0, curve[1])
  if (previous < 100) curve.push(100, curve[curve.length - 1])
  return curve.length <= 2 * maxCurvePoints ? curve : 'invalid'
}

function readEffector(value: SutValue | undefined): Effector | undefined {
  if (!(value instanceof Uint8Array) || value.length < 40) return
  const view = new DataView(value.buffer, value.byteOffset, value.byteLength)
  const header = view.getUint32(0)
  if (header < 40 || header > value.length) return
  const flags = view.getUint32(8)
  const minimums = [12, 16, 20, 24].map((offset) => view.getInt32(offset))
  // Pressure and tilt have consecutive blocks, even if one of the inputs is disabled.
  const pressureLength = view.getUint32(32)
  const tiltLength = view.getUint32(36)
  return {
    flags, minimums,
    pressureCurve: flags & pressure ? pointsFrom(view, header, pressureLength) : undefined,
    tiltCurve: flags & tilt ? pointsFrom(view, header + pressureLength, tiltLength, true) : undefined,
    tiltMaximum: header >= 44 ? view.getUint32(40) : 0,
    extraData: header + pressureLength + tiltLength < value.length ||
      (header >= 48 && view.getUint32(44) !== 0) || header > 48,
  }
}

function amount(effector: Effector | undefined, input: number): number {
  if (!effector || !(effector.flags & input)) return 0
  return clamp(100 - effector.minimums[[pressure, tilt, velocity, random].indexOf(input)], 0, 100)
}

function tiltMaximum(effector: Effector | undefined): number {
  return effector && (effector.flags & tilt) ? effector.tiltMaximum : 0
}

function importCurve(source: Curve, label: string, notes: Set<string>): number[] | undefined {
  if (source === 'invalid') {
    notes.add(`The brush ${label} curve could not be read.`)
    return
  }
  return source
}

function isDefaultCurve(curve: number[], fallback: number[]): boolean {
  return curve.length === 4 && curve[1] === fallback[0] && curve[3] === fallback[fallback.length - 1]
}

const blendModes: Record<number, BrushDetail['blend']> = {
  0: 'source-over', 1: 'darken', 2: 'multiply', 3: 'color-burn', 6: 'lighten', 7: 'screen', 8: 'color-dodge',
  10: 'lighter', 12: 'overlay', 13: 'soft-light', 14: 'hard-light', 15: 'difference', 20: 'exclusion',
  24: 'hue', 25: 'saturation', 26: 'color', 27: 'destination-out', 34: 'compare-density',
}
const dualModes: Record<number, BrushDetail['dualMode']> = {
  1: 'darken', 2: 'multiply', 5: 'subtract', 10: 'add', 11: 'add',
}

export function readSutDetail(row: SutRow, size: number, notes: Set<string>): {
  detail: BrushDetail
  pressureSensitive: boolean
  stabilization?: number
} {
  const detail: BrushDetail = {}
  const get = (field: string, fallback = 0) => numeric(row, field, fallback)
  const has = (field: string) => Boolean(get(field))
  const mapNumber = (target: NumericDetail, field: string, min = 0, max = 100) => {
    const value = get(field, NaN)
    if (Number.isFinite(value)) detail[target] = clamp(value, min, max)
  }
  const effector = (field: string) => {
    const value = row.get(field.toLowerCase())
    const settings = readEffector(value)
    if (!settings && value instanceof Uint8Array) notes.add('Some CSP pen dynamics could not be read.')
    return settings
  }
  const setAmount = (target: NumericDetail, source: Effector | undefined, input: number) => {
    const strength = amount(source, input)
    if (strength) detail[target] = strength
  }

  const sizeEffect = effector('BrushSizeEffector')
  const opacityEffect = effector('BrushOpacityEffector')
  const flowEffect = effector('BrushFlowEffector')
  const gapEffect = effector('BrushIntervalEffector')
  const thicknessEffect = effector('BrushThicknessEffector')
  const sizePressure = amount(sizeEffect, pressure)
  const pressureSensitive = sizePressure > 0
  if (pressureSensitive) {
    if (sizePressure !== 100) detail.minSize = 100 - sizePressure
    // An explicit linear curve still uses CSP's size range. The basic pen has a different response.
    detail.pressureCurve = importCurve(sizeEffect?.pressureCurve, 'size pressure', notes) ?? [0, 0, 100, 100]
  }
  if (has('BrushAtLeast1Pixel')) detail.minPixel = true
  if (has('BrushSizeSyncViewScale')) detail.screenSize = true
  setAmount('sizeRandom', sizeEffect, random)
  setAmount('sizeTilt', sizeEffect, tilt)
  const sizeTiltMaximum = tiltMaximum(sizeEffect)
  if (sizeTiltMaximum > 100 && sizeEffect?.tiltCurve && sizeEffect.tiltCurve !== 'invalid') {
    detail.sizeTiltMax = Math.min(200, sizeTiltMaximum)
  }
  setAmount('sizeSpeed', sizeEffect, velocity)
  setAmount('opacityPressure', opacityEffect, pressure)
  setAmount('opacityRandom', opacityEffect, random)
  setAmount('opacityTilt', opacityEffect, tilt)
  const opacityTiltMaximum = tiltMaximum(opacityEffect)
  if (opacityTiltMaximum > 100 && opacityEffect?.tiltCurve && opacityEffect.tiltCurve !== 'invalid') {
    detail.opacityTiltMax = Math.min(200, opacityTiltMaximum)
  }
  setAmount('opacitySpeed', opacityEffect, velocity)
  setAmount('densityPressure', flowEffect, pressure)
  setAmount('densityTilt', flowEffect, tilt)
  setAmount('densitySpeed', flowEffect, velocity)
  setAmount('densityRandom', flowEffect, random)
  setAmount('thicknessPressure', thicknessEffect, pressure)
  const curves = [
    ['sizeTiltCurve', sizeEffect, tilt, 'size tilt', sizeTiltMaximum],
    ['opacityPressureCurve', opacityEffect, pressure, 'opacity pressure'],
    ['opacityTiltCurve', opacityEffect, tilt, 'opacity tilt', opacityTiltMaximum],
    ['densityPressureCurve', flowEffect, pressure, 'density pressure'],
    ['densityTiltCurve', flowEffect, tilt, 'density tilt'],
    ['thicknessPressureCurve', thicknessEffect, pressure, 'thickness pressure'],
  ] as const
  for (const [key, effect, input, label, maximum = 100] of curves) {
    if (!amount(effect, input) && maximum <= 100) continue
    const isTilt = input === tilt
    const curve = importCurve(isTilt ? effect?.tiltCurve : effect?.pressureCurve, label, notes)
    if (curve && !isDefaultCurve(curve, detailDefaults[key])) detail[key] = curve
  }
  setAmount('gapRandom', gapEffect, random)
  if (has('BrushAdjustFlowByInterval')) detail.densityGap = true
  if ([sizeEffect, opacityEffect, flowEffect, thicknessEffect].some((effect) => effect &&
    (effect.extraData || effect.flags & ~(pressure | tilt | velocity | random))) ||
    (gapEffect?.flags && gapEffect.flags & ~random) ||
    (thicknessEffect?.flags && thicknessEffect.flags & ~pressure)) {
    notes.add('Some pen dynamics use a simpler response in Sketchlet.')
  }
  const flowTiltMaximum = tiltMaximum(flowEffect)
  if ((sizeTiltMaximum && sizeTiltMaximum !== (detail.sizeTiltMax ?? 100)) ||
    (opacityTiltMaximum && opacityTiltMaximum !== (detail.opacityTiltMax ?? 100)) ||
    (flowTiltMaximum && flowTiltMaximum !== 100)) {
    notes.add('Some CSP tilt limits could not be reproduced.')
  }

  const composite = get('CompositeMode', NaN)
  const blend = blendModes[composite]
  if (blend && blend !== 'source-over') detail.blend = blend
  else if (!blend && Number.isFinite(composite)) notes.add('The CSP blending mode uses Normal in Sketchlet.')
  const smoothing = (['none', 'weak', 'medium', 'strong'] as const)[get('AntiAlias', -1)]
  if (smoothing && smoothing !== 'medium') detail.aa = smoothing

  if (has('BrushUseWaterColor')) {
    detail.mixing = 'blend'
    mapNumber('paint', 'BrushMixColor')
    mapNumber('paintDensity', 'BrushMixAlpha')
    mapNumber('stretch', 'BrushMixColorExtension')
    notes.add('CSP color mixing is approximated.')
  }
  const strokeColor = has('BrushChangeStrokeColor')
  if (strokeColor || has('BrushChangePatternColor')) {
    if (strokeColor) detail.perStroke = true
    const prefix = strokeColor ? 'BrushStroke' : 'Brush'
    const hue = get(`${prefix}HueChange`) / 1.8
    const saturation = get(`${prefix}SaturationChange`)
    const brightness = get(`${prefix}ValueChange`)
    if (hue) detail.hue = clamp(Math.abs(hue), 0, 100)
    if (saturation) detail.saturation = clamp(Math.abs(saturation), 0, 100)
    if (brightness) detail.brightness = clamp(Math.abs(brightness), 0, 100)
    notes.add('CSP color jitter is approximated.')
  }

  const angleFlags = get('BrushRotationEffector')
  // The 0x40 bit selects line direction in rotation effectors, where 0x03 alone is fixed.
  if ((angleFlags & directionOfLine) || (angleFlags & 0x03) === 0x02) detail.angleMode = 'direction'
  if (angleFlags & random) detail.angleRandom = clamp(get('BrushRotationRandomScale', 100) * 1.8, 0, 180)
  if (angleFlags & ~(0x03 | directionOfLine | random)) notes.add('Some CSP angle dynamics could not be reproduced.')
  if (has('BrushRibbon')) detail.ribbon = true
  if (has('BrushBlendPatternByDarken')) detail.darkenTips = true
  if (has('BrushContinuousPlot')) detail.continuous = true
  const order = get('BrushPatternOrderType')
  if (order === 3) detail.repeat = 'random'
  else if (order || has('BrushPatternOrderType2')) notes.add('The CSP tip repeat method uses sequential tips in Sketchlet.')

  if (has('BrushUseSpray')) {
    detail.spray = true
    const sourceSize = get('BrushSpraySize', NaN)
    if (Number.isFinite(sourceSize)) {
      const percent = has('BrushSpraySizeSyncBrushSize') ? sourceSize : 100 * pixels(sourceSize, get('BrushSpraySizeUnit')) / size
      detail.particleSize = clamp(percent, 1, 100)
    }
    const count = get('BrushSprayDensity', NaN)
    if (Number.isFinite(count)) detail.particles = Math.round(clamp(count, 1, 32))
    // CSP sets the diameter of the spray and increases bias toward its center.
    // Sketchlet controls the spread radius as a percentage of the diameter.
    detail.deviation = (100 - clamp(get('BrushSprayBias'), 0, 100)) / 2
    const particleFlags = get('BrushRotationEffectorInSpray')
    if (particleFlags & random) detail.particleAngle = clamp(get('BrushRotationRandomInSpray', 100) * 1.8, 0, 180)
    if ((particleFlags & 0x03) === 0x02) detail.angleMode = 'direction'
    notes.add('CSP spray placement and particle dynamics are approximated.')
  }

  if (row.get('textureimage') instanceof Uint8Array) {
    mapNumber('textureDensity', 'TextureDensity')
    mapNumber('textureScale', 'TextureScale2', 10, 500)
    mapNumber('textureBrightness', 'TextureBrightness', -100, 100)
    mapNumber('textureContrast', 'TextureContrast', -100, 100)
    if (has('TextureRotate')) detail.textureAngle = signedAngle(get('TextureRotate'))
    if (has('TextureReverseDensity')) detail.textureInvert = true
    if (has('TextureForPlot')) detail.textureEach = true
    const mode = get('TextureCompositeMode')
    if (mode === 1 || mode === 2) detail.textureMode = 'subtract'
    else if (mode) notes.add('The CSP texture mode uses Multiply in Sketchlet.')
    const textureEffect = effector('TextureDensityEffector')
    setAmount('texturePressure', textureEffect, pressure)
    if (detail.texturePressure) {
      const curve = importCurve(textureEffect?.pressureCurve, 'texture pressure', notes)
      if (curve && !isDefaultCurve(curve, detailDefaults.texturePressureCurve)) detail.texturePressureCurve = curve
    }
    if (has('TextureStressDensity') || (detail.texturePressure && !detail.textureEach) ||
        (textureEffect && (textureEffect.extraData || textureEffect.flags & ~pressure))) {
      notes.add('Some CSP texture density effects could not be reproduced.')
    }
  }

  if (has('UseDualBrush')) {
    detail.dual = true
    const dualComposite = get('DualBrushCompositeMode', NaN)
    const mode = dualModes[dualComposite]
    if (mode) detail.dualMode = mode
    else if (Number.isFinite(dualComposite)) notes.add('The CSP dual brush mode uses Multiply in Sketchlet.')
    const dualSize = get('DualSize', NaN)
    const ratio = has('SyncDualBrushSize') ? dualSize : 100 * pixels(dualSize, get('DualSizeUnit')) / size
    if (Number.isFinite(ratio)) detail.dualSize = clamp(ratio, 1, 300)
    mapNumber('dualHardness', 'DualHardness')
    mapNumber('dualRoundness', 'DualThickness', 1)
    mapNumber('dualFlow', 'DualFlow', 1)
    const dualRotation = get('DualRotation', NaN)
    if (Number.isFinite(dualRotation) || has('DualVerticalThicknes')) {
      detail.dualAngle = signedAngle(get('DualRotation') + (has('DualVerticalThicknes') ? 90 : 0))
    }
    const interval = get('DualAutoIntervalType')
    if (interval) detail.dualSpacing = automaticSpacing(interval)
    else mapNumber('dualSpacing', 'DualInterval', 1, 500)
    if (has('DualUseSpray')) detail.dualSpray = (100 - clamp(get('DualSprayBias'), 0, 100)) / 2
    if (row.get('dualtextureimage') instanceof Uint8Array) mapNumber('dualTexture', 'DualTextureDensity')
    if (row.get('dualtextureimage') instanceof Uint8Array || has('DualUseSpray') || has('ChangeRGBByDual') ||
      get('DualRotationEffector') & ~1) notes.add('Some secondary brush effects are approximated.')
  }

  if (has('BrushUseWaterEdge')) {
    detail.edge = clamp(pixels(get('BrushWaterEdgeRadius', 3), get('BrushWaterEdgeRadiusUnit')), 0, 20)
    mapNumber('edgeOpacity', 'BrushWaterEdgeAlphaPower')
    mapNumber('edgeDarkness', 'BrushWaterEdgeValuePower')
    detail.edgeBlur = clamp(pixels(get('BrushWaterEdgeBlur'), get('BrushWaterEdgeBlurUnit')), 0, 100)
    if (has('BrushWaterEdgeAfterDrag')) notes.add('The watercolor edge is applied during the stroke in Sketchlet.')
  }

  const stabilization = get('Stickness', NaN)
  if (has('BrushUseRevision')) mapNumber('postCorrection', 'BrushRevision')
  if (has('BrushSharpenCorner')) detail.sharp = true
  if (has('FlickerReductionBySpeed')) detail.adjustSpeed = true
  if (has('BrushEraseAllLayer') || has('BrushUseVectorEraser')) notes.add('CSP layer and vector erasing could not be reproduced.')
  if (has('BrushUseReferLayer')) {
    detail.antiOverflow = true
    mapNumber('tolerance', 'FillColorMargin')
    if (has('FillUseExpand')) mapNumber('areaScale', 'FillExpandLength', -10, 10)
    notes.add('Anti-overflow uses the current Sketchlet canvas.')
  }

  const target = row.get('brushinouttarget')
  if (target instanceof Uint8Array) readTaper(row, target, detail, notes)
  return { detail, pressureSensitive, stabilization: Number.isFinite(stabilization) ? clamp(stabilization, 0, 100) : undefined }
}

function readTaper(row: SutRow, target: Uint8Array, detail: BrushDetail, notes: Set<string>): void {
  if (target.length < 12 || !(numeric(row, 'BrushUseIn', 0) || numeric(row, 'BrushUseOut', 0))) return
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength)
  const count = view.getUint32(4)
  if (view.getUint32(0) !== 12 || view.getUint32(8) !== 12 || count > 32 || count * 12 + 12 > target.length) return
  let size: number | undefined
  let opacity: number | undefined
  for (let index = 0; index < count; index++) {
    const offset = 12 + index * 12
    if (!view.getUint32(offset + 4)) continue
    if (view.getUint32(offset) === 0x3e9) size = clamp(view.getUint32(offset + 8), 0, 100)
    if (view.getUint32(offset) === 0x3fd) opacity = clamp(view.getUint32(offset + 8), 0, 100)
  }
  if (size === undefined && opacity === undefined) {
    if (count) notes.add('The CSP starting and ending targets could not be reproduced.')
    return
  }
  const type = numeric(row, 'BrushInOutType', 0)
  if (type !== 0 && type !== 1) {
    notes.add('The CSP starting and ending mode could not be reproduced.')
    return
  }
  for (const [side, key] of [['In', 'taperStart'], ['Out', 'taperEnd']] as const) {
    if (!numeric(row, `BrushUse${side}`, 0)) continue
    // The editor only has relative taper lengths. Use a 100 px reference stroke.
    const length = type === 1 ? numeric(row, `Brush${side}Ratio`, 0) :
      pixels(numeric(row, `Brush${side}Length`, 0), numeric(row, `Brush${side}LengthUnit`, 0))
    detail[key] = clamp(length, 0, 100)
  }
  detail.taperMin = size ?? opacity
  if (opacity !== undefined) detail.taperOpacity = true
  notes.add('CSP starting and ending effects are approximated.')
}
