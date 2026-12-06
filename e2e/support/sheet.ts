import type { Page } from '@playwright/test';

/** Um item do menu ⋮ no celular, onde ele é uma folha inferior (decisão 391). */
export function sheetItem({ page, name }: { page: Page; name: string | RegExp }) {
  return page.getByRole('dialog').getByRole('button', { name });
}
