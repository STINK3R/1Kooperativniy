import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminApi } from './types';

/** Загрузка одного адреса: старый ответ не перекрывает новый, прежние данные видны до прихода новых. */
export function useLoad<T>(api: AdminApi, path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const turn = useRef(0);
  const reload = useCallback(() => {
    const mine = ++turn.current;
    return api(path).then(
      (result) => { if (mine === turn.current) { setData(result as T); setError(''); } },
      (e: Error) => { if (mine === turn.current) setError(e.message || 'Не удалось загрузить'); },
    );
  }, [api, path]);
  useEffect(() => {
    const counter = turn;
    void reload();
    return () => { counter.current++; };
  }, [reload]);
  return { data, setData, error, reload };
}
