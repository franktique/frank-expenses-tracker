import {
  BANK_LABELS,
  type StoredStatement,
  type ParsedStatement,
  type AppCard,
} from '@/types/card-statements';

const normalized = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const hasWord = (text: string, word: string) =>
  normalized(text)
    .split(/[^a-z0-9]+/)
    .includes(word);

const BANK_WORD = {
  nu: 'nu',
  falabella: 'falabella',
  davivienda: 'davivienda',
};

/** Tarjetas de la app que son la del extracto, por sus últimos 4 dígitos. */
export function cardsOf(
  e: Pick<ParsedStatement, 'bank' | 'numbers'>,
  cards: AppCard[]
): AppCard[] {
  const same = cards.filter((t) => e.numbers.includes(t.lastFour));
  const ofBank = same.filter((t) =>
    e.bank === 'nu'
      ? /^nu/.test(normalized(t.bank))
      : normalized(t.bank).includes(BANK_WORD[e.bank])
  );
  return ofBank.length ? ofBank : same.length === 1 ? same : [];
}

/**
 * Categoría con la que se paga esta tarjeta. Solo se adivina cuando una gana
 * con claridad; si no, la elige el dueño.
 */
export function paymentCategory(
  e: Pick<ParsedStatement, 'bank' | 'numbers' | 'holder'>,
  categories: { id: string; name: string }[]
): string | null {
  const names = normalized(e.holder).split(/\s+/);
  const scores = categories
    .map((c) => {
      const digits = e.numbers.some((n) => c.name.includes(n));
      const bank =
        hasWord(c.name, BANK_WORD[e.bank]) ||
        (e.bank === 'falabella' && hasWord(c.name, 'cmr')) ||
        (e.bank === 'nu' && hasWord(c.name, 'nubank'));
      if (!bank && !digits) return { id: c.id, p: 0 };
      const owner = normalized(c.name)
        .split(/[^a-z0-9]+/)
        .some((w) => w.length >= 3 && names.some((n) => n.startsWith(w)));
      const isCard = /tarjeta|\btc\b|\btdc\b/.test(normalized(c.name));
      return {
        id: c.id,
        p:
          (digits ? 8 : 0) +
          (bank ? 4 : 0) +
          (owner ? 2 : 0) +
          (isCard ? 1 : 0),
      };
    })
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p);
  if (!scores.length) return null;
  if (scores[1] && scores[1].p === scores[0].p) return null;
  return scores[0].id;
}

export const cardName = (bank: string, lastFour: string) =>
  `${bank} ${lastFour}`;

export const statementName = (e: Pick<ParsedStatement, 'bank' | 'lastFour'>) =>
  cardName(BANK_LABELS[e.bank], e.lastFour);

/** Los extractos que se pagan con la misma categoría comparten presupuesto. */
export function dueByCategory(
  statements: Pick<StoredStatement, 'paymentCategoryId' | 'minimumPayment'>[],
  categoryId: string | null
): { cards: number; total: number } {
  const own = statements.filter(
    (e) => categoryId !== null && e.paymentCategoryId === categoryId
  );
  return {
    cards: own.length,
    total: own.reduce((s, e) => s + e.minimumPayment, 0),
  };
}
