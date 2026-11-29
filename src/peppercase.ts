// Peppercase-specific defaults used by the spreadsheet import (Team → Import spreadsheet).

/** The 24 Bambu Lab PLA Basic colours in the Peppercase range: these get the minimum. Spreadsheet spellings are fine. */
export const PEPPERCASE_RANGE = [
  'Yellow', 'Sunflower Yellow', 'Gold', 'Pumpkin Orange', 'Orange', 'Hot Pink', 'Magenta', 'Red', 'Maroon Red', 'Purple',
  'Indigo Purple', 'Bright Green', 'Bamboo Green', 'Mistletoe Green', 'Turquoise', 'Cyan', 'Blue', 'Cocoa Brown', 'Bronze',
  'Grey', 'Silver', 'Blue Grey', 'Dark Grey', 'Black',
]

/** Business filament that isn't in the PLA Basic spreadsheet but has a minimum to keep. */
export const PEPPERCASE_EXTRAS = [
  { brand: 'Siddament', material: 'Matte PLA', color: 'Pure White', hex: '#F4F4F0', min: 5 },
]
