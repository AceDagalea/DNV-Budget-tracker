export type Category = { id: string; label: string; color: string; icon: string };

export const CATEGORIES: Category[] = [
  { id: 'home', label: 'Home', color: '#7A5CF0', icon: 'home' },
  { id: 'food', label: 'Food', color: '#12A57A', icon: 'food' },
  { id: 'transport', label: 'Transport', color: '#E08A00', icon: 'transport' },
  { id: 'bills', label: 'Bills', color: '#0F9BB5', icon: 'bills' },
  { id: 'health', label: 'Health', color: '#E0457B', icon: 'health' },
  { id: 'work', label: 'Work', color: '#4C9A8F', icon: 'work' },
  { id: 'fun', label: 'Fun', color: '#C2410C', icon: 'fun' },
  { id: 'other', label: 'Other', color: '#7D8D8A', icon: 'other' },
];

export const categoryById = (id?: string): Category =>
  CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

export type Suggestion = { name: string; category: string; businessPercent?: number };

/** Starter suggestions per kind, shown until the household has its own history. */
export const SUGGESTIONS: Record<'oneOffs' | 'expenses' | 'incomes', Suggestion[]> = {
  oneOffs: [
    { name: 'Groceries', category: 'food' },
    { name: 'Fuel', category: 'transport' },
    { name: 'Pharmacy', category: 'health' },
    { name: 'Coffee', category: 'food' },
    { name: 'Dinner out', category: 'fun' },
  ],
  expenses: [
    { name: 'Rent', category: 'home' },
    { name: 'Electricity', category: 'home' },
    { name: 'Internet', category: 'bills' },
    { name: 'Phones', category: 'bills' },
    { name: 'Cuota de autónomo', category: 'work', businessPercent: 100 },
    { name: 'Gestoría', category: 'work', businessPercent: 100 },
    { name: 'Phone and internet', category: 'bills', businessPercent: 50 },
    { name: 'Gym', category: 'health' },
  ],
  incomes: [
    { name: 'Salary', category: 'work' },
    { name: 'Invoices', category: 'work' },
  ],
};

/** Guess a category from an item name, for items saved before categories existed. */
export function guessCategory(name: string): string {
  const n = name.toLowerCase();
  const rules: [RegExp, string][] = [
    [/rent|alquiler|hipoteca|mortgage|electric|luz|water|agua|gas|home|casa|comunidad/, 'home'],
    [/grocer|mercadona|lidl|carrefour|aldi|food|super|coffee|caf|restaurant|dinner|lunch/, 'food'],
    [/fuel|gasolina|petrol|car|coche|taxi|uber|bus|metro|train|renfe|parking|insurance/, 'transport'],
    [/internet|phone|m[oó]vil|fibra|netflix|spotify|stream|subscription|bill/, 'bills'],
    [/gym|health|pharm|farmacia|doctor|dentist|seguro m[eé]dico|sanitas|adeslas/, 'health'],
    [/aut[oó]nomo|cuota|gestor|laptop|software|cowork|office|invoice|work/, 'work'],
    [/cinema|bar|holiday|trip|travel|concert|fun/, 'fun'],
  ];
  return rules.find(([re]) => re.test(n))?.[1] ?? 'other';
}

/**
 * Bills that are always a business expense for an autónomo: the RETA fee (cuota de autónomo,
 * deductible in full, art. 30.2.1ª LIRPF) and the gestoría. Returns the business share or undefined.
 */
export function guessBusinessPercent(name: string): number | undefined {
  const n = name.toLowerCase();
  if (/aut[oó]nomo|\breta\b|cuota de aut|gestor[ií]a|\bgestor\b/.test(n)) return 100;
  return undefined;
}

/**
 * Likely IVA rate on a business cost, as a starting point the user can change: 0 for things without
 * IVA (the cuota, insurance and bank fees are exempt, art. 20 LIVA), 10% for restaurants and food
 * service, 4% for books, 21% otherwise (art. 90 and 91 LIVA).
 */
export function guessIvaRate(name: string): number {
  const n = name.toLowerCase();
  if (/aut[oó]nomo|cuota|\breta\b|seguro|insurance|banco|bank|comisi[oó]n|alquiler de vivienda|tasa|impuesto|ibi\b/.test(n)) return 0;
  if (/restaurant|men[uú] del d[ií]a|comida|lunch|dinner|cena|caf[eé]|hotel|taxi|transporte|train|renfe|bus|metro|agua\b|water/.test(n)) return 10;
  if (/libro|book|peri[oó]dico|newspaper/.test(n)) return 4;
  return 21;
}

/** Bills that are usually a spending budget filled in with receipts: groceries and the supermarket. */
export const isBudgetName = (name: string): boolean => /grocer|supermerc|compra|alimentaci|comida de casa/i.test(name);
