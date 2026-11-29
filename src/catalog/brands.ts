// Preset menus for brands other than Bambu Lab.
// Colours are a common starting set per type (names and swatches are approximate). Anything missing can be added in
// the app with "+ New colour/type/brand" and is then saved for the whole team.

export interface PresetColor {
  name: string
  hex: string
  hex2?: string
}

const c = (name: string, hex: string): PresetColor => ({ name, hex })

const CORE = [
  c('Black', '#111111'), c('White', '#F5F5F2'), c('Grey', '#8E9089'), c('Dark Grey', '#4A4C4E'), c('Silver', '#A6A9AA'),
  c('Red', '#C12E1F'), c('Orange', '#FF6A13'), c('Yellow', '#F4D03F'), c('Green', '#1E9A4A'), c('Light Blue', '#6EC1E4'),
  c('Blue', '#1F4FA8'), c('Purple', '#6A3FA0'), c('Pink', '#F28DB2'), c('Brown', '#7B4B2A'), c('Beige', '#E8D7B9'),
  c('Gold', '#C9A43A'), c('Skin', '#F1C6A7'), c('Natural', '#EDE6D6'),
]
const PLUS = CORE.filter((x) => x.name !== 'Natural')
const MATTE = [
  c('Matte Black', '#1C1C1C'), c('Matte White', '#EFEDE8'), c('Matte Grey', '#8A8C8C'), c('Matte Dark Grey', '#4B4D4F'),
  c('Matte Red', '#B23A2F'), c('Matte Orange', '#E7742E'), c('Matte Yellow', '#E8C547'), c('Matte Green', '#3C8D4F'),
  c('Matte Olive', '#6B6B3A'), c('Matte Blue', '#2F5D9E'), c('Matte Navy', '#1F2B4A'), c('Matte Purple', '#6C4F9C'),
  c('Matte Pink', '#E7A1B5'), c('Matte Beige', '#DCC9A8'), c('Matte Brown', '#6E4B36'), c('Matte Ivory', '#F2EBDC'),
]
const SILK = [
  c('Silk Gold', '#D4AF37'), c('Silk Silver', '#C0C0C0'), c('Silk Copper', '#B87333'), c('Silk Bronze', '#A97142'),
  c('Silk Red', '#B3242B'), c('Silk Blue', '#2B5FC4'), c('Silk Green', '#2E9A5B'), c('Silk Purple', '#7B3FB0'),
  c('Silk Pink', '#E88BB6'), c('Silk White', '#F2F0EA'), c('Silk Black', '#202020'),
  { name: 'Silk Rainbow', hex: '#E0457B', hex2: '#3FA7D6' }, { name: 'Silk Dual Gold/Silver', hex: '#D4AF37', hex2: '#C0C0C0' },
]
const PETG = [
  c('Black', '#111111'), c('White', '#F5F5F2'), c('Grey', '#8E9089'), c('Clear', '#DDEFF5'), c('Red', '#C12E1F'),
  c('Orange', '#FF6A13'), c('Yellow', '#F4D03F'), c('Green', '#1E9A4A'), c('Blue', '#1F4FA8'), c('Purple', '#6A3FA0'),
  c('Translucent Blue', '#7FB5E6'), c('Translucent Green', '#86D19A'), c('Translucent Red', '#E58A8A'),
]
const TECH = [
  c('Black', '#111111'), c('White', '#F5F5F2'), c('Grey', '#8E9089'), c('Red', '#C12E1F'), c('Orange', '#FF6A13'),
  c('Yellow', '#F4D03F'), c('Green', '#1E9A4A'), c('Blue', '#1F4FA8'), c('Natural', '#EDE6D6'),
]
const TPU = [
  c('Black', '#111111'), c('White', '#F5F5F2'), c('Grey', '#8E9089'), c('Clear', '#DDEFF5'), c('Red', '#C12E1F'),
  c('Orange', '#FF6A13'), c('Yellow', '#F4D03F'), c('Green', '#1E9A4A'), c('Blue', '#1F4FA8'), c('Purple', '#6A3FA0'),
]
const CF = [c('Black', '#1E1E1E'), c('Grey', '#5F6367')]

type Types = Record<string, PresetColor[]>

/** Brand → type → colours. Ordered roughly by how common they are in Australia. */
export const OTHER_BRANDS: Record<string, Types> = {
  Siddament: { PLA: CORE, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG, ABS: TECH, ASA: TECH, 'TPU 85A': TPU, 'TPU 95A': TPU },
  eSUN: { 'PLA+': PLUS, 'PLA Matte': MATTE, 'PLA Silk': SILK, 'PLA+HS': PLUS, PETG: PETG, 'ABS+': TECH, ASA: TECH, 'TPU 95A': TPU },
  Polymaker: { 'PolyTerra PLA': MATTE, 'PolyLite PLA': CORE, 'PolyLite PLA Silk': SILK, 'PolyLite PETG': PETG, 'PolyLite ASA': TECH, 'PolyLite ABS': TECH, 'PolyFlex TPU95': TPU, 'PolyMide CoPA': CF },
  Elegoo: { PLA: CORE, 'PLA+': PLUS, 'Rapid PLA+': PLUS, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG, 'Rapid PETG': PETG, 'TPU 95A': TPU },
  Sunlu: { PLA: CORE, 'PLA+': PLUS, 'PLA Matte': MATTE, 'PLA Silk': SILK, 'High Speed PLA': PLUS, PETG: PETG, ABS: TECH, 'TPU 95A': TPU },
  Creality: { 'Hyper PLA': CORE, 'CR-PLA': CORE, 'Hyper PLA Matte': MATTE, 'CR-Silk': SILK, 'Hyper PETG': PETG, 'Hyper ABS': TECH, 'Hyper PLA-CF': CF, 'CR-TPU': TPU },
  Anycubic: { PLA: CORE, 'PLA+': PLUS, 'High Speed PLA': PLUS, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG, ABS: TECH, TPU: TPU },
  '3D Fillies': { PLA: CORE, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG, ABS: TECH, TPU: TPU },
  Jayo: { PLA: CORE, 'PLA+': PLUS, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG, TPU: TPU },
  Overture: { PLA: CORE, 'PLA+': PLUS, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG, 'Easy PETG': PETG, ABS: TECH, TPU: TPU },
  Prusament: { PLA: CORE, PETG: PETG, ASA: TECH, 'PC Blend': TECH, 'PETG Carbon Fiber': CF },
  Kingroon: { PLA: CORE, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG },
  Flashforge: { PLA: CORE, 'PLA Matte': MATTE, 'PLA Silk': SILK, PETG: PETG, ABS: TECH, TPU: TPU },
  Hatchbox: { PLA: CORE, PETG: PETG, ABS: TECH, TPU: TPU },
}
