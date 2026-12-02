// Geocoding: Nominatim (OpenStreetMap) — free, no key required
// Restaurant search: Foursquare Places API v3 — requires FOURSQUARE_API_KEY server-side

export function getCurrentLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => reject(new Error('Unable to get your location. Please allow location access or enter an address.'))
    )
  })
}

export async function geocodeAddress(query) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&addressdetails=1`
  const res = await fetch(url, {
    headers: { 'Accept-Language': 'en', 'User-Agent': 'LuckyTable/1.0' },
  })
  if (!res.ok) throw new Error('Geocoding service unavailable. Please try again.')
  const data = await res.json()
  if (!data.length) throw new Error(`Could not find "${query}". Try a city name, zip code, or full address.`)
  return {
    lat: parseFloat(data[0].lat),
    lng: parseFloat(data[0].lon),
    label: data[0].display_name,
  }
}

// ~15 mph effective straight-line speed (25 mph road speed × ~0.6 road-to-straight-line correction)
export function driveTimeToRadius(minutes) {
  return Math.min(Math.round(400 * minutes), 40000)
}

// Foursquare's server-side `categories` param is silently ignored in the current
// Places API — use `query` to bias results by meal type instead.
const MEAL_QUERIES = {
  all:       'restaurant',
  breakfast: 'breakfast brunch cafe',
  lunch:     'restaurant',
  dinner:    'restaurant',
  treat:     'dessert ice cream bakery',
}

// Client-side safety net: keywords that identify food/drink venues.
// Filters out non-food results (parks, shoe stores, libraries, etc.) that slip through.
const FOOD_WORDS = [
  'restaurant', 'café', 'cafe', 'bistro', 'diner', 'grill', 'kitchen', 'eatery',
  'gastropub', 'pub', 'tavern', 'bar', 'lounge', 'brewpub', 'taproom',
  'pizza', 'pizzeria', 'burger', 'sandwich', 'taco', 'sushi', 'noodle', 'ramen',
  'steak', 'steakhouse', 'seafood', 'bbq', 'barbecue', 'wings', 'chophouse',
  'breakfast', 'brunch', 'bakery', 'bagel', 'donut', 'waffle', 'crepe',
  'dessert', 'ice cream', 'gelato', 'frozen yogurt',
  'coffee', 'espresso', 'tea', 'juice', 'smoothie',
  'deli', 'buffet', 'food court', 'food hall',
  'chinese', 'japanese', 'korean', 'thai', 'vietnamese', 'indian', 'curry',
  'mexican', 'italian', 'french', 'greek', 'mediterranean', 'spanish',
  'caribbean', 'cuban', 'latin', 'ethiopian', 'african', 'middle eastern',
  'kebab', 'shawarma', 'falafel', 'gyro', 'pho', 'dim sum', 'dumpling',
]

export const CUISINES = [
  { value: 'fastfood',      label: 'Fast Food',     emoji: '🍟', query: 'fast food',             words: ['fast food', 'burger', 'hot dog', 'fried chicken', 'taco', 'sandwich', 'pizza', 'wings'] },
  { value: 'american',      label: 'American',      emoji: '🍔', query: 'american restaurant',   words: ['american', 'burger', 'diner', 'bbq', 'barbecue', 'steak', 'wings', 'grill', 'southern', 'gastropub'] },
  { value: 'mexican',       label: 'Mexican',       emoji: '🌮', query: 'mexican',               words: ['mexican', 'taco', 'burrito', 'tex-mex', 'latin'] },
  { value: 'italian',       label: 'Italian',       emoji: '🍝', query: 'italian',               words: ['italian', 'pizza', 'pasta'] },
  { value: 'pizza',         label: 'Pizza',         emoji: '🍕', query: 'pizza',                 words: ['pizza'] },
  { value: 'chinese',       label: 'Chinese',       emoji: '🥡', query: 'chinese',               words: ['chinese', 'dim sum', 'szechuan', 'cantonese', 'dumpling'] },
  { value: 'japanese',      label: 'Japanese',      emoji: '🍣', query: 'japanese sushi ramen',  words: ['japanese', 'sushi', 'ramen'] },
  { value: 'thai',          label: 'Thai',          emoji: '🍜', query: 'thai',                  words: ['thai'] },
  { value: 'vietnamese',    label: 'Vietnamese',    emoji: '🍲', query: 'vietnamese pho',        words: ['vietnamese', 'pho'] },
  { value: 'indian',        label: 'Indian',        emoji: '🍛', query: 'indian',                words: ['indian', 'curry'] },
  { value: 'mediterranean', label: 'Mediterranean', emoji: '🥙', query: 'mediterranean greek',   words: ['mediterranean', 'greek', 'middle eastern', 'lebanese', 'turkish', 'falafel', 'shawarma', 'gyro', 'kebab'] },
  { value: 'seafood',       label: 'Seafood',       emoji: '🦞', query: 'seafood',               words: ['seafood', 'fish', 'oyster', 'poke'] },
]

function categoryText(categories) {
  return (categories ?? []).map((c) => (c.name ?? '').toLowerCase()).join(' ')
}

function isFoodVenue(categories) {
  const text = categoryText(categories)
  return FOOD_WORDS.some((w) => text.includes(w))
}

// Real price data is a paid Foursquare field, so estimate a tier from the venue's categories.
const PRICEY_WORDS = ['steakhouse', 'steak', 'chophouse', 'fine dining', 'french', 'wine bar', 'molecular', 'tapas']
const CHEAP_WORDS = [
  'fast food', 'taco', 'burrito', 'burger', 'hot dog', 'fried chicken', 'pizza', 'sandwich', 'deli',
  'food truck', 'food court', 'bakery', 'donut', 'bagel', 'coffee', 'café', 'cafe', 'ice cream',
  'frozen yogurt', 'dessert', 'juice', 'smoothie', 'bubble tea', 'pho', 'noodle', 'wings', 'snack',
]

function estimatePriceTier(categories) {
  const text = categoryText(categories)
  if (PRICEY_WORDS.some((w) => text.includes(w))) return 3
  if (CHEAP_WORDS.some((w) => text.includes(w))) return 1
  return 2
}

// price/rating/stats are premium fields — omit to stay on free tier
const FSQ_FIELDS = 'fsq_place_id,name,location,latitude,longitude,categories,tel,website'

export async function searchNearbyRestaurants(location, radius, category = 'all', maxPrice = 0, cuisine = null) {
  const { lat, lng } = location
  const cuisineDef = CUISINES.find((c) => c.value === cuisine)

  // Foursquare also ignores its `price` filter param on the free tier, so price is filtered client-side.
  const params = new URLSearchParams({
    ll: `${lat},${lng}`,
    radius: Math.min(radius, 40000),
    query: cuisineDef?.query ?? MEAL_QUERIES[category] ?? MEAL_QUERIES.all,
    limit: 50,
    sort: 'RELEVANCE',
    fields: FSQ_FIELDS,
  })

  const apiBase = import.meta.env.VITE_API_BASE ?? ''
  const res = await fetch(`${apiBase}/api/foursquare?${params}`)
  if (!res.ok) throw new Error('Restaurant search failed. Please try again.')

  const data = await res.json()
  if (data.error) throw new Error(data.error)

  let results = (data.results ?? [])
    .filter((biz) => isFoodVenue(biz.categories))
    .filter((biz) => !cuisineDef || cuisineDef.words.some((w) => categoryText(biz.categories).includes(w)))
    .filter((biz) => !maxPrice || estimatePriceTier(biz.categories) <= maxPrice)
    .map(mapFoursquareBusiness)

  // Shuffle so results aren't always in the same geographic order
  for (let i = results.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[results[i], results[j]] = [results[j], results[i]]
  }

  return results.slice(0, 20)
}

// ── Helpers ──────────────────────────────

const SUIT_MAP = [
  {
    keywords: ['japanese', 'sushi', 'chinese', 'thai', 'asian', 'korean', 'vietnamese', 'ramen', 'noodle', 'dim sum', 'indian', 'curry', 'pho', 'dumpling'],
    suit: '♠', color: '#1a1a2e',
  },
  {
    keywords: ['italian', 'french', 'mediterranean', 'pizza', 'european', 'spanish', 'greek', 'seafood', 'pasta', 'wine'],
    suit: '♥', color: '#8b0000',
  },
  {
    keywords: ['american', 'burger', 'bbq', 'barbecue', 'steak', 'pub', 'diner', 'sandwich', 'wings', 'grill', 'hot dog', 'sports bar'],
    suit: '♦', color: '#8b0000',
  },
  {
    keywords: ['mexican', 'latin', 'middle eastern', 'ethiopian', 'african', 'caribbean', 'cafe', 'coffee', 'bakery', 'tacos', 'shawarma', 'falafel', 'ice cream', 'dessert', 'cake', 'donut', 'waffle', 'crepe', 'breakfast', 'brunch'],
    suit: '♣', color: '#1a1a2e',
  },
]

function getSuit(categoryName) {
  const text = (categoryName ?? '').toLowerCase()
  for (const entry of SUIT_MAP) {
    if (entry.keywords.some((k) => text.includes(k))) return { suit: entry.suit, color: entry.color }
  }
  return { suit: '♣', color: '#1a1a2e' }
}

function mapFoursquareBusiness(biz) {
  const cat = biz.categories?.[0]
  const categoryName = cat?.name ?? 'Restaurant'
  const { suit, color } = getSuit(categoryName)
  const priceTier = estimatePriceTier(biz.categories)

  // New API: locality/region instead of city/state, lat/lng at root level
  const loc = biz.location ?? {}
  const addressParts = [loc.address, loc.locality, loc.region, loc.postcode].filter(Boolean)
  const address = addressParts.length > 0 ? addressParts.join(', ') : null

  return {
    id: biz.fsq_place_id,
    name: biz.name,
    cuisine: categoryName,
    address,
    phone: biz.tel ?? null,
    website: biz.website ?? null,
    openingHours: null,
    priceLevel: priceTier,
    priceLabel: `~${'$'.repeat(priceTier)}`,
    rating: null,
    reviewCount: null,
    lat: biz.latitude ?? null,
    lng: biz.longitude ?? null,
    suit,
    suitColor: color,
  }
}
