/**
 * Price comparison built from scanned receipts: every receipt line becomes a price at a shop on a day,
 * lines for the same product are grouped (automatically where the names clearly match, and by the
 * household's own "same product?" answers otherwise), and each product's shops are compared per
 * litre, kg or unit. No React Native imports.
 */
import type { BudgetData } from '../budget';
import type { Cents } from '../money';
import { Basis, parseName, shopName, similarity } from './products';

/** The household's answer to "same product?" for two product keys. Synced like other lists. */
export type PriceLink = { id: string; a: string; b: string; same: boolean };

export type PriceObs = {
  /** "<receipt item id>/<line index>" */
  id: string;
  key: string;
  name: string;
  shop: string;
  date: string;
  /** What the line cost. */
  amount: Cents;
  basis: Basis;
  /** Litres, kg or units bought on this line. */
  units: number;
  /** Cents per litre, kg or unit (not rounded). */
  unit: number;
  /** Far from this product's usual price: probably misread. Left out of the comparison. */
  check?: boolean;
};

export type ShopPrice = { shop: string; unit: number; date: string; count: number; latest: PriceObs };

export type Product = {
  id: string;
  label: string;
  basis: Basis;
  keys: string[];
  obs: PriceObs[];
  /** Latest price at each shop, cheapest first. */
  shops: ShopPrice[];
  /** Grouped from more than one name (by the app or by you), so it can be split. */
  merged: boolean;
};

export type Suggestion = { id: string; a: string; b: string; nameA: string; nameB: string; shopA: string; shopB: string };

export type PriceIndex = {
  /** Products with prices from 2 or more shops, most bought first. */
  compared: Product[];
  /** Every product. */
  all: Product[];
  suggestions: Suggestion[];
  /** Roughly what buying each compared product at its cheapest shop would save a month. */
  monthlySaving: Cents;
  shops: ShopSummary[];
};

export type ShopSummary = {
  shop: string;
  /** Compared products bought here. */
  products: number;
  /** How many of them are cheapest here. */
  cheapestFor: string[];
  /** On average, how much above the cheapest shop (0.09 = 9% more). */
  above: number;
};

export const linkId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Every product line on every receipt with a shop. Discounts and blank lines are left out. */
export function observations(data: BudgetData): PriceObs[] {
  const out: PriceObs[] = [];
  for (const month of Object.values(data.months)) {
    for (const item of month.oneOffs) {
      const r = item.receipt;
      if (!r?.shop?.trim() || !r.lines.length) continue;
      const shop = shopName(r.shop);
      const date = item.date ?? `${month.month}-01`;
      r.lines.forEach((line, i) => {
        if (!(line.amount > 0) || !line.name.trim()) return;
        const p = parseName(line.name);
        const qty = line.qty && line.qty > 1 ? line.qty : 1;
        let basis: Basis = 'item';
        let units = qty;
        if (line.kg) [basis, units] = ['kg', line.kg];
        else if (p.size) [basis, units] = [p.size.basis, p.size.amount * qty];
        out.push({
          id: `${item.id}/${i}`,
          key: p.key,
          name: p.label,
          shop,
          date,
          amount: line.amount,
          basis,
          units,
          unit: line.amount / units,
        });
      });
    }
  }
  return out;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const mostCommon = <T>(xs: T[]): T => {
  const counts = new Map<T, number>();
  xs.forEach((x) => counts.set(x, (counts.get(x) ?? 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
};

/** Build the whole comparison. `today` sets the 90-day window for the monthly saving. */
export function priceIndex(data: BudgetData, links: PriceLink[] = data.priceLinks ?? [], today = new Date()): PriceIndex {
  const obs = observations(data);
  const byKey = new Map<string, PriceObs[]>();
  obs.forEach((o) => byKey.set(o.key, [...(byKey.get(o.key) ?? []), o]));
  const keys = [...byKey.keys()];
  const decided = new Map(links.map((l) => [linkId(l.a, l.b), l.same]));
  const basisOf = (k: string) => mostCommon(byKey.get(k)!.map((o) => o.basis));
  const shopsOf = (k: string) => new Set(byKey.get(k)!.map((o) => o.shop));

  // Group keys: the household's "same" answers, plus names whose words all match ("leche ent" / "leche entera").
  const parent = new Map(keys.map((k) => [k, k]));
  const find = (k: string): string => (parent.get(k) === k ? k : find(parent.get(k)!));
  const join = (a: string, b: string) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) parent.set(rb, ra);
  };
  const pairs: { a: string; b: string; score: number }[] = [];
  for (let i = 0; i < keys.length; i++)
    for (let j = i + 1; j < keys.length; j++) {
      const [a, b] = [keys[i], keys[j]];
      const answer = decided.get(linkId(a, b));
      if (answer === true) join(a, b);
      if (answer !== undefined || basisOf(a) !== basisOf(b)) continue;
      const score = similarity(a, b);
      if (score >= 0.5) pairs.push({ a, b, score });
    }
  // A user's "not the same" on any two names keeps their groups apart.
  const apart = (a: string, b: string) => {
    const ga = keys.filter((k) => find(k) === find(a));
    const gb = keys.filter((k) => find(k) === find(b));
    return ga.some((x) => gb.some((y) => decided.get(linkId(x, y)) === false));
  };
  pairs.sort((x, y) => y.score - x.score);
  for (const p of pairs) if (p.score === 1 && find(p.a) !== find(p.b) && !apart(p.a, p.b)) join(p.a, p.b);

  // Close calls the household hasn't answered yet, best first, one per pair of groups.
  const suggestions: Suggestion[] = [];
  const asked = new Set<string>();
  for (const p of pairs) {
    const [ra, rb] = [find(p.a), find(p.b)];
    if (ra === rb || apart(p.a, p.b)) continue;
    const pair = linkId(ra, rb);
    if (asked.has(pair)) continue;
    // Only worth asking when it would compare two shops.
    const sa = shopsOf(p.a);
    const sb = shopsOf(p.b);
    if ([...sb].every((s) => sa.has(s))) continue;
    asked.add(pair);
    const [oa, ob] = [byKey.get(p.a)![0], byKey.get(p.b)![0]];
    suggestions.push({ id: linkId(p.a, p.b), a: p.a, b: p.b, nameA: oa.name, nameB: ob.name, shopA: oa.shop, shopB: ob.shop });
  }

  // Products.
  const groups = new Map<string, string[]>();
  keys.forEach((k) => groups.set(find(k), [...(groups.get(find(k)) ?? []), k]));
  const all: Product[] = [];
  for (const [root, ks] of groups) {
    const all0 = ks.flatMap((k) => byKey.get(k)!);
    const basis = mostCommon(all0.map((o) => o.basis));
    const list = all0.filter((o) => o.basis === basis).sort((a, b) => a.date.localeCompare(b.date));
    if (list.length >= 3) {
      const m = median(list.map((o) => o.unit));
      list.forEach((o) => {
        if (o.unit > m * 2.5 || o.unit < m * 0.4) o.check = true;
      });
    }
    const good = list.filter((o) => !o.check);
    const shops: ShopPrice[] = [];
    for (const shop of new Set(good.map((o) => o.shop))) {
      const at = good.filter((o) => o.shop === shop);
      const latest = at[at.length - 1];
      shops.push({ shop, unit: latest.unit, date: latest.date, count: at.length, latest });
    }
    shops.sort((a, b) => a.unit - b.unit || a.shop.localeCompare(b.shop));
    all.push({ id: root, label: mostCommon(list.map((o) => o.name)), basis, keys: ks, obs: list, shops, merged: ks.length > 1 });
  }
  all.sort((a, b) => b.obs.length - a.obs.length || a.label.localeCompare(b.label));
  const compared = all.filter((p) => p.shops.length >= 2);

  // Monthly saving: what was paid above each product's cheapest price over the last 90 days.
  const from = new Date(today.getTime() - 90 * 86400000).toISOString().slice(0, 10);
  let extra = 0;
  let earliest = today.toISOString().slice(0, 10);
  for (const p of compared) {
    const cheapest = p.shops[0].unit;
    for (const o of p.obs)
      if (!o.check && o.date >= from) {
        extra += Math.max(0, o.unit - cheapest) * o.units;
        if (o.date < earliest) earliest = o.date;
      }
  }
  const months = Math.max(1, (today.getTime() - new Date(earliest).getTime()) / (30 * 86400000));
  const monthlySaving = Math.round(extra / Math.min(3, months));

  // Shops.
  const shopNames = new Set(compared.flatMap((p) => p.shops.map((s) => s.shop)));
  const shops: ShopSummary[] = [...shopNames].map((shop) => {
    const here = compared.filter((p) => p.shops.some((s) => s.shop === shop));
    const above = here.map((p) => p.shops.find((s) => s.shop === shop)!.unit / p.shops[0].unit - 1);
    return {
      shop,
      products: here.length,
      cheapestFor: here.filter((p) => p.shops[0].shop === shop).map((p) => p.label),
      above: above.reduce((a, b) => a + b, 0) / Math.max(1, above.length),
    };
  });
  shops.sort((a, b) => a.above - b.above || b.products - a.products);

  return { compared, all, suggestions, monthlySaving, shops };
}

/** Answer "same product?" for two keys (replacing an earlier answer). */
export function answerLink(links: PriceLink[], a: string, b: string, same: boolean): PriceLink[] {
  const id = linkId(a, b);
  return [...links.filter((l) => l.id !== id), { id, a, b, same }];
}

/** Undo a product's grouping: every two of its names are marked as not the same. */
export function splitProduct(links: PriceLink[], product: Product): PriceLink[] {
  let out = links;
  for (let i = 0; i < product.keys.length; i++)
    for (let j = i + 1; j < product.keys.length; j++) out = answerLink(out, product.keys[i], product.keys[j], false);
  return out;
}

/** "per litre", "per kg", "each" or "" for a product's basis. */
export const BASIS_LABEL: Record<Basis, string> = { l: 'per litre', kg: 'per kg', each: 'each', item: '' };
