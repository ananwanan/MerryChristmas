import { defaults, parseCard, type Card } from './schema';
export * from './schema';

export const key = 'christmas.card.v1';
export class Personalization {
  current: Card = defaults;
  saved = false;
  constructor(read = true) {
    const bundled = import.meta.env?.CARD_DATA;
    if (bundled) {
      try {
        this.current = parseCard(bundled);
        this.saved = true;
      } catch {
        /* use public example */
      }
    }
    if (read)
      try {
        const data = localStorage.getItem(key);
        if (data) {
          this.current = parseCard(data);
          this.saved = true;
        }
      } catch {
        /* session only */
      }
  }
  draft() {
    return structuredClone(this.current);
  }
  apply(data: unknown, save = false) {
    this.current = parseCard(JSON.stringify(data));
    if (save) {
      try {
        localStorage.setItem(key, JSON.stringify(this.current));
        this.saved = true;
      } catch {
        return false;
      }
    }
    return true;
  }
  clear() {
    try {
      localStorage.removeItem(key);
    } catch {
      return false;
    }
    this.saved = false;
    this.current = defaults;
    return true;
  }
}
