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
