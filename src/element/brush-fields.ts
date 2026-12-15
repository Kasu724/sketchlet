import { detailDefaults, type BrushDetail, type BrushPreset } from '../contract.js'

type Basic = 'size' | 'pressure' | 'opacity' | 'hardness' | 'angle' | 'spacing' | 'flow' | 'roundness' | 'stabilization'
export type Key = Basic | Exclude<keyof BrushDetail, `${string}Curve`>
export interface ResponseCurve {
  key: Extract<keyof BrushDetail, `${string}Curve`>
  strength: 'pressure' | 'sizeTilt' | 'opacityPressure' | 'opacityTilt' | 'densityPressure' | 'densityTilt' | 'thicknessPressure'
  title: string
}

const responseCurves: readonly ResponseCurve[] = [
  { key: 'pressureCurve', strength: 'pressure', title: 'Size pressure curve' },
  { key: 'sizeTiltCurve', strength: 'sizeTilt', title: 'Size tilt curve' },
  { key: 'opacityPressureCurve', strength: 'opacityPressure', title: 'Opacity pressure curve' },
  { key: 'opacityTiltCurve', strength: 'opacityTilt', title: 'Opacity tilt curve' },
  { key: 'densityPressureCurve', strength: 'densityPressure', title: 'Density pressure curve' },
  { key: 'densityTiltCurve', strength: 'densityTilt', title: 'Density tilt curve' },
  { key: 'thicknessPressureCurve', strength: 'thicknessPressure', title: 'Thickness pressure curve' },
]

export const curveFor = (key: Key) => responseCurves.find(curve => curve.strength === key)

export interface Field {
  key: Key
  title: string
  help: string
  options?: readonly string[]
  range?: [min: number, max: number, unit: string]
}
interface Section { name: string; fields: Field[]; note?: string; subsection?: boolean }
const range = (key: Key, title: string, help: string, min = 0, max = 100, unit = '%'): Field =>
  ({ key, title, help, range: [min, max, unit] })
const check = (key: Key, title: string, help: string): Field => ({ key, title, help })
const select = (key: Key, title: string, help: string, ...options: string[]): Field => ({ key, title, help, options })
const shape = ['round', 'square', 'diamond', 'material']
export const sections: Section[] = [
  { name: 'Brush Size', fields: [
    range('size', 'Brush size', 'Diameter in drawing pixels. The preview scales large brushes to fit.', .7, 2000, 'px'),
    check('screenSize', 'Specify by size on screen', 'Keep the same visible diameter when zooming. Each stroke records the converted size.'),
    check('minPixel', 'At least 1 pixel', 'Keep fine lines from disappearing at low pressure.'),
    check('pressure', 'Size by pressure', 'Use the curve below when your pen reports varying pressure. Mouse and touch keep a steady size.'),
    range('minSize', 'Minimum size', 'Smallest diameter as a fraction of the selected size at light pressure.'),
    range('sizeTilt', 'Size by tilt', 'Set how strongly the tilt curve changes the diameter. Requires pen tilt input.'),
    range('sizeTiltMax', 'Max size by tilt', 'Set the upper diameter limit when the tilt curve is active.', 100, 200),
    range('sizeSpeed', 'Size by velocity', 'Reduce the diameter of fast strokes.'),
    range('sizeRandom', 'Random size', 'Vary the diameter from one impression to the next.'),
  ] },
  { name: 'Ink', fields: [
    range('opacity', 'Opacity', 'Limit the opacity of the entire stroke, including overlaps.', 1),
    select('blend', 'Blending mode', 'Composite the stroke with the pixels beneath it.', 'source-over','multiply','screen','overlay','darken','lighten','color-dodge','color-burn','hard-light','soft-light','difference','exclusion','hue','saturation','color','luminosity','lighter','destination-over','destination-out'),
    select('mixing', 'Color mixing', 'Pick up color beneath the brush. Running carries the picked-up color along the line.', 'off','blend','running','blur'),
    range('paint', 'Amount of paint', 'Balance foreground pigment against color picked up from the drawing.'),
    range('paintDensity', 'Density of paint', 'Control how strongly mixed paint covers the surface.'),
    range('stretch', 'Color stretch', 'Carry sampled pigment farther along a stroke.'),
    range('opacityPressure', 'Opacity by pressure', 'Set how strongly the pressure curve changes stroke opacity.'),
    range('opacityTilt', 'Opacity by tilt', 'Set how strongly the tilt curve changes stroke opacity. Requires pen tilt input.'),
    range('opacitySpeed', 'Opacity by velocity', 'Vary opacity with drawing speed.'),
    range('opacityRandom', 'Random opacity', 'Vary opacity between brush impressions.'),
  ] },
  { name: 'Color Jitter', fields: [
    range('hue', 'Hue', 'Shift the hue randomly around your foreground color.'),
    range('saturation', 'Saturation', 'Vary color intensity.'),
    range('brightness', 'Brightness', 'Vary lightness across the stroke.'),
    check('perStroke', 'Randomize per stroke', 'Pick one variation for the whole stroke instead of changing each impression.'),
  ] },
  { name: 'Anti-aliasing', fields: [
    select('aa', 'Anti-aliasing', 'Choose pixel edges or a smoothing strength for the tip.', 'none','weak','medium','strong'),
  ] },
  { name: 'Brush shape', fields: [
    select('shape', 'Tip shape', 'Use a geometric tip or the material loaded below.', ...shape),
  ], note: 'Copy the tip, spray, stroke and texture settings from another brush without replacing its ink or correction settings.' },
  { name: 'Brush tip', subsection: true, fields: [
    range('hardness', 'Hardness', 'Soften the outer edge of each impression.'),
    range('roundness', 'Roundness', 'Set the thickness of the tip across its short axis.', 1),
    range('thicknessPressure', 'Thickness by pressure', 'Set how strongly the pressure curve changes thickness across the short axis.'),
    range('angle', 'Angle', 'Rotate the tip around its center.', -180, 180, '°'),
    select('angleMode', 'Angle dynamics', 'Align the tip with the stroke direction or pen azimuth, or scatter the orientation.', 'fixed','direction','pen','random'),
    range('angleRandom', 'Random angle', 'Allow the angle to vary by this many degrees.', 0, 180, '°'),
    check('flipX', 'Flip horizontally', 'Mirror an asymmetric material left to right.'),
    check('flipY', 'Flip vertically', 'Mirror an asymmetric material top to bottom.'),
    range('flow', 'Flow', 'Brush density controls how much ink each impression deposits.', 1),
    check('densityGap', 'Adjust density by gap', 'Compensate for changing overlap as the interval changes.'),
    range('densityPressure', 'Density by pressure', 'Set how strongly the pressure curve changes ink deposited per impression.'),
    range('densityTilt', 'Density by tilt', 'Set how strongly the tilt curve changes ink per impression. Requires pen tilt input.'),
    range('densitySpeed', 'Density by velocity', 'Reduce the ink per impression as drawing speed increases.'),
    range('densityRandom', 'Random density', 'Vary the amount of ink on individual impressions.'),
  ] },
  { name: 'Spraying effect', subsection: true, fields: [
    check('spray', 'Spraying effect', 'Scatter multiple smaller tips across the brush diameter.'),
    range('particleSize', 'Particle size', 'Diameter of each particle relative to brush size.', 1),
    range('particles', 'Particle density', 'Number of particles per impression, subject to the rendering budget.', 1, 32, ''),
    range('deviation', 'Spray deviation', 'Change the distribution of particles around the center.'),
    range('particleAngle', 'Particle rotation', 'Rotate particles within the spray.', 0, 180, '°'),
  ] },
  { name: 'Stroke', subsection: true, fields: [
    range('spacing', 'Spacing', 'Gap between successive impressions as a percentage of the brush diameter.', 1, 500),
    range('gapRandom', 'Random spacing', 'Vary the distance between successive impressions.'),
    check('continuous', 'Continuous spraying', 'Continue depositing ink while you hold the pointer still.'),
    select('repeat', 'Repeat method', 'Cycle through a set of material tips, reverse the order, alternate directions or choose randomly.', 'sequence','reverse','alternate','random'),
    check('ribbon', 'Ribbon', 'Orient and stretch impressions to follow the line.'),
    check('darkenTips', 'Blend brush tips with Darken', 'Change how overlapping impressions build up on the same stroke.'),
  ] },
  { name: 'Texture', subsection: true, fields: [
    select('texture', 'Texture', 'Use a generated grain or load a grayscale image as a repeating pattern.', 'none','paper','canvas','noise','material'),
    range('textureDensity', 'Texture density', 'Increase the influence of the grain.'),
    check('textureInvert', 'Invert texture', 'Exchange the light and dark parts of the texture.'),
    range('textureScale', 'Scale ratio', 'Set the size of each repeat.', 10, 500),
    range('textureAngle', 'Rotation angle', 'Rotate the grain.', -180, 180, '°'),
    range('textureBrightness', 'Brightness', 'Shift the overall value of the texture.', -100),
    range('textureContrast', 'Contrast', 'Adjust the separation between peaks and valleys.', -100),
    select('textureMode', 'Texture mode', 'Change how the pattern modifies brush coverage.', 'multiply','subtract','overlay','height'),
    check('textureEach', 'Apply by each plot', 'Anchor the texture to each impression instead of the drawing.'),
  ] },
  { name: '2 - Brush shape', fields: [
    check('dual', 'Dual brush', 'Combine a second tip with the primary brush. The following four groups adjust this second tip.'),
    select('dualMode', 'Mode', 'Combine the two tip masks before applying ink.', 'multiply','add','subtract','darken'),
    range('dualSize', 'Second brush size', 'Scale the second tip relative to the first.', 1, 300),
  ] },
  { name: '2 - Brush tip', subsection: true, fields: [
    select('dualShape', 'Second tip shape', 'Select the shape of the second impression.', ...shape),
    range('dualHardness', 'Second hardness', 'Soften the edge of the second tip.'),
    range('dualRoundness', 'Second roundness', 'Control the thickness of the secondary tip.', 1),
    range('dualAngle', 'Second angle', 'Rotate the secondary tip.', -180, 180, '°'),
    range('dualFlow', 'Second density', 'Adjust the strength of the secondary mask.', 1),
  ] },
  { name: '2 - Spraying effect', subsection: true, fields: [range('dualSpray', 'Second spray', 'Scatter the second tip within the primary impression.')] },
  { name: '2 - Stroke', subsection: true, fields: [range('dualSpacing', 'Second spacing', 'Set the spacing of the second tip.', 1, 500)] },
  { name: '2 - Texture', subsection: true, fields: [range('dualTexture', 'Second grain', 'Add grain to the second brush mask.')] },
  { name: 'Watercolor edge', fields: [
    range('edge', 'Watercolor edge', 'Give the stroke a darker rim. Set the width to zero to turn it off.', 0, 20, 'px'),
    range('edgeOpacity', 'Edge opacity', 'Control how strongly the rim is painted.'),
    range('edgeDarkness', 'Darkness', 'Darken the pigment around the edge.'),
    range('edgeBlur', 'Blurring width', 'Soften the transition from the edge to the interior.'),
  ] },
  { name: 'Erase', fields: [], note: 'Sketchlet has one raster surface. Erasers remove alpha from that surface. Vector intersections and multi-layer erasing require a layered vector document.' },
  { name: 'Correction', fields: [
    check('sharp', 'Sharp angles', 'Keep corners when smoothing the input path.'),
    range('stabilization', 'Stabilization', 'Filter small movements as you draw. Higher settings add more lag.'),
    check('adjustSpeed', 'Adjust by speed', 'Adapt stabilization to the speed of your stroke.'),
    select('stabilizationMode', 'Stabilization mode', 'Choose a balance between responsiveness and smoothing.', 'balanced','responsive','steady'),
    range('postCorrection', 'Post correction', 'Smooth the line again after lifting the pen.'),
  ], note: 'Ruler snapping and vector magnets require objects outside the raster surface.' },
  { name: 'Starting and ending', fields: [
    range('taperStart', 'Starting', 'Length of the opening taper as a percentage of the line.'),
    range('taperEnd', 'Ending', 'Length of the closing taper. Final length is calculated when you lift the pen.'),
    range('taperMin', 'Minimum taper', 'Keep this percentage of the diameter at the tapered end.'),
    check('taperOpacity', 'Taper opacity', 'Fade the ink toward tapered endpoints.'),
  ] },
  { name: 'Anti-overflow', fields: [
    check('antiOverflow', 'Do not cross lines', 'Use the existing drawing at the start of the stroke as the boundary.'),
    range('tolerance', 'Color margin', 'Allow more color variation when finding the boundary.'),
    range('areaScale', 'Area scaling', 'Expand or contract the protected region.', -10, 10, 'px'),
  ], note: 'Boundaries come from the current drawing. Separate reference layers and vector paths are unavailable.' },
]

export const fields = sections.flatMap(section => section.fields)
export const quickKeys: Key[] = ['opacity','flow','hardness','spacing','roundness','angle','stabilization','pressure']

export function readField(brush: BrushPreset, key: Key) {
  if (key === 'shape' && brush.tip && !brush.detail?.shape) return 'material'
  if (key in detailDefaults) {
    const name = key as keyof BrushDetail
    return brush.detail?.[name] ?? detailDefaults[name]
  }
  return brush[key as Basic] ?? 0
}

export function setDetail<K extends keyof BrushDetail>(brush: BrushPreset, key: K, value: BrushDetail[K]) {
  const detail = brush.detail ??= {}
  if (value === detailDefaults[key] && !(key === 'shape' && brush.tip)) delete detail[key]
  else detail[key] = value
  if (!Object.keys(detail).length) delete brush.detail
}
