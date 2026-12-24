/** Curated kid-safe MakerWorld browse categories → default search keywords. */
export const KID_SAFE_CATEGORIES: Record<
  string,
  { label: string; keyword: string; description: string }
> = {
  popular: {
    label: 'Popular',
    keyword: 'kids toy fidget fun print in place',
    description: 'Trending kid-safe models',
  },
  toys: {
    label: 'Toys & Fidgets',
    keyword: 'fidget toy kids spinner',
    description: 'Toys and fidgets',
  },
  games: {
    label: 'Games & Puzzles',
    keyword: 'puzzle game board dice kids',
    description: 'Games and puzzles',
  },
  animals: {
    label: 'Animals & Dinos',
    keyword: 'animal dinosaur cute kids toy',
    description: 'Animals and dinosaurs',
  },
  vehicles: {
    label: 'Vehicles',
    keyword: 'car truck train plane miniature kids',
    description: 'Vehicles and miniatures',
  },
  desk: {
    label: 'Desk & Organizers',
    keyword: 'desk organizer holder stand tray',
    description: 'Desk organizers',
  },
  clips: {
    label: 'Clips & Holders',
    keyword: 'clip cable holder hook bag',
    description: 'Clips and holders',
  },
  sports: {
    label: 'Sports',
    keyword: 'sports ball soccer basketball kids',
    description: 'Sports models',
  },
  edu: {
    label: 'Educational / STEM',
    keyword: 'educational stem math science kids school',
    description: 'Educational and STEM models',
  },
  space: {
    label: 'Space & Robots',
    keyword: 'space robot rocket astronaut kids toy',
    description: 'Space and robots',
  },
}

export function resolveSearchKeyword(
  category: string | null | undefined,
  userKeyword: string | null | undefined,
): string {
  const q = (userKeyword ?? '').trim()
  if (q) return q
  const cat = (category ?? 'popular').toLowerCase()
  return KID_SAFE_CATEGORIES[cat]?.keyword ?? KID_SAFE_CATEGORIES.popular.keyword
}
