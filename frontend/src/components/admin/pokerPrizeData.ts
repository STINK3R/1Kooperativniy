/* Общие данные особых призов турниров: места, регионы, формат строки. */

export const PLACES: [number, string][] = [[1, '1 место'], [2, '2 место'], [3, '3–4 место, каждому'], [5, '5–8 место, каждому'], [9, '9–16 место, каждому']];
export const REGIONS: Record<string, string> = { moscow: 'Москва', rubel: 'Россия и Беларусь' };

export type SpecialPrize = { place: number; kind: 'item' | 'packs'; title: string; image: string | null; image_url?: string | null; packs: number };

/** Призы в форме — без служебных полей превью. */
export const prizesPayload = (rows: SpecialPrize[]) => rows.map(({ place, kind, title, image, packs }) => ({ place, kind, title, image, packs }));
