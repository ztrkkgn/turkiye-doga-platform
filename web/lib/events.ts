import catalog from './events-catalog.json' with { type: 'json' };

export type EventCategory = 'fire' | 'water';
export interface NatureEvent {
  id: string;
  slug: string;
  title: string;
  location: string;
  province: string;
  year: number;
  date: string;
  category: EventCategory;
  coordinates: [number, number];
  summary: string;
  story: string[];
  analysis: {status: 'available' | 'pending'; summaryUrl?: string};
  sources: {title: string; url: string; publisher: string}[];
  coordinateNote: string;
}

export const EVENTS = catalog.events as NatureEvent[];
export const CATALOG_UPDATED_AT = catalog.updatedAt;
export const eventBySlug = (slug: string) => EVENTS.find(event => event.slug === slug);
export const categoryLabel = (category: EventCategory) => category === 'fire' ? 'Orman yangını' : 'Su ve sulak alan';
export const analysisLabel = (event: NatureEvent) => event.analysis.status === 'available' ? 'Olay dönemi analizi var' : 'Kaynaklı olay kaydı';
export function eventDateLabel(event: NatureEvent) {
  if (/^\d{4}$/.test(event.date)) return `${event.year} · yıl düzeyinde kayıt`;
  return new Intl.DateTimeFormat('tr-TR', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'}).format(new Date(event.date));
}

export function searchText(text: string) {
  return text.toLocaleLowerCase('tr-TR').replaceAll('ı','i').normalize('NFD').replace(/\p{Diacritic}/gu,'');
}

function tokenVariants(token: string): string[] {
  const variants = [token];
  if (token.length >= 3) {
    // Handle Turkish consonant softening (ünsüz yumuşaması: k->ğ, p->b, t->d)
    // and reverse lookup when searching an inflected form (e.g. kuraklığı -> kuraklık).
    if (token.endsWith('k')) variants.push(`${token.slice(0, -1)}g`);
    else if (token.endsWith('p')) variants.push(`${token.slice(0, -1)}b`);
    else if (token.endsWith('t')) variants.push(`${token.slice(0, -1)}d`);
    const hardened = token.replace(/g([aeiu]+)$/, 'k').replace(/b([aeiu]+)$/, 'p').replace(/d([aeiu]+)$/, 't');
    if (hardened !== token && hardened.length >= 3) variants.push(hardened);
  }
  return variants;
}

function matchesQuery(haystack: string, words: string[], query: string): boolean {
  const tokens = searchText(query.trim()).split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every(token => {
    if (token.length <= 2) {
      return words.some(word => word.startsWith(token));
    }
    return tokenVariants(token).some(variant => haystack.includes(variant));
  });
}

export function filterEvents(events: NatureEvent[], query: string, category: EventCategory | 'all', analyzedOnly: boolean) {
  const trimmed = query.trim();
  return events.filter(event => {
    if (category !== 'all' && event.category !== category) return false;
    if (analyzedOnly && event.analysis.status !== 'available') return false;
    if (!trimmed) return true;
    const haystack = searchText(`${event.title} ${event.location} ${event.province} ${event.year} ${categoryLabel(event.category)} ${event.summary}`);
    const words = haystack.split(/[^a-z0-9]+/).filter(Boolean);
    return matchesQuery(haystack, words, trimmed);
  });
}
