export type ModelCategory =
  | 'Toys & Fidgets'
  | 'Desk & Organizers'
  | 'Puzzles & Games'
  | 'Miniatures & Vehicles'
  | 'Clips & Holders'
  | 'Custom'

export interface ModelDimensions {
  width: number
  depth: number
  height: number
}

export interface ModelRecord {
  id: string
  filename: string
  title: string
  category: string
  description: string
  tags: string[]
  /** Display / primary filament label (legacy). Prefer `filaments` for filtering. */
  filament: 'PLA' | 'PETG' | 'TPU' | string
  /** Normalized recommended filaments for catalog filters. */
  filaments?: Array<'PLA' | 'PETG' | 'TPU' | string>
  dimensions: ModelDimensions
  printTime: string
  filamentWeight: string
  filePath: string
  fileType: 'stl' | '3mf'
  source: 'starter' | 'custom'
  hidden?: boolean
}

export interface ParentPinRecord {
  salt: string
  hash: string
  createdAt: string
}

export const FILAMENT_COLORS = [
  { id: 'bambu-green', name: 'Bambu Green', hex: '#00AE42' },
  { id: 'ocean-blue', name: 'Ocean Blue', hex: '#1E90FF' },
  { id: 'cherry-red', name: 'Cherry Red', hex: '#E6392F' },
  { id: 'sunshine-yellow', name: 'Sunshine Yellow', hex: '#F4C430' },
  { id: 'tangerine', name: 'Tangerine Orange', hex: '#FF7A18' },
  { id: 'pure-white', name: 'Pure White', hex: '#F5F5F5' },
] as const

export const A1_MINI_BED_MM = 180

export const CATEGORIES = [
  'Toys & Fidgets',
  'Desk & Organizers',
  'Puzzles & Games',
  'Miniatures & Vehicles',
  'Clips & Holders',
  'Custom',
] as const
