/* Общие данные особых призов турниров: места, регионы, формат строки. */

export const PLACES: [number, string][] = [[1, '1 место'], [2, '2 место'], [3, '3–4 место, каждому'], [5, '5–8 место, каждому'], [9, '9–16 место, каждому']];
export const REGIONS: Record<string, string> = { moscow: 'Москва', rubel: 'Россия и Беларусь' };

export type SpecialPrize = { place: number; kind: 'item' | 'packs'; title: string; image: string | null; image_url?: string | null; packs: number; days: number };

/** Срок действия по умолчанию: вещь — указать адрес, паки — открыть. */
export const PRIZE_DAYS: Record<SpecialPrize['kind'], number> = { item: 14, packs: 30 };

/** «1 день», «3 дня», «14 дней». */
export const daysLabel = (n: number) => {
  const a = Math.abs(n) % 100, b = a % 10;
  return `${n} ${a > 10 && a < 20 ? 'дней' : b === 1 ? 'день' : b >= 2 && b <= 4 ? 'дня' : 'дней'}`;
};

/** Призы в форме — без служебных полей превью. */
export const prizesPayload = (rows: SpecialPrize[]) => rows.map(({ place, kind, title, image, packs, days }) => ({ place, kind, title, image, packs, days: days || PRIZE_DAYS[kind] }));
