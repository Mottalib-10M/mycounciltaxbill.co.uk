/** Registry of guides: every file of `src/content/pages/` is loaded here. */
import type { PageDef, Group } from './guide-types';
import { PAGE_DATE_DEFAULT } from '../data/site-config';
const mods = import.meta.glob<{ default: PageDef }>('../content/pages/*.ts', { eager: true });
export const PAGES: PageDef[] = Object.entries(mods)
  .map(([file, m]) => {
    const g = m.default;
    const base = file.split('/').pop()!.replace(/\.ts$/, '');
    if (g.id !== base) throw new Error(`${file}: id “${g.id}” differs from the file name`);
    return g;
  })
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
export const GROUPS: Group[] = ['bands', 'discounts', 'premiums', 'paying', 'nations', 'regions', 'councils'];
export const pageById = (id: string) => PAGES.find((p) => p.id === id);
/** Dates of one page (MASTERFACTORY IV.8.2): its own fields, else the date of the 2026/27 tables. */
export const pageDates = (p: PageDef) => ({ published: p.published ?? PAGE_DATE_DEFAULT, updated: p.updated ?? PAGE_DATE_DEFAULT });
