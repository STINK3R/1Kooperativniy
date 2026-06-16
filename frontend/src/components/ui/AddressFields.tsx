import { useState, useCallback, useEffect, type ReactNode } from 'react';
import { AddressSuggestions, type DaDataAddress, type DaDataSuggestion } from 'react-dadata';
import 'react-dadata/dist/react-dadata.css';
import { MapPin, Building2, Home, DoorOpen, Lock, Check } from 'lucide-react';

const DADATA_TOKEN = import.meta.env.VITE_DADATA_TOKEN || '4db52c4e2258e21b8db04e7b9b49ccd2805298c0';

interface AddressFieldsProps {
  value: string;
  onChange: (value: string) => void;
}

const INPUT_CLS = 'w-full pl-9 pr-3 py-2.5 border-[1.5px] border-border rounded-lg text-[16px] text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]';
const ICON_CLS = 'absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none z-10';
const CONTAINER_CLS = 'relative';
const SUGGESTIONS_CLS = 'absolute top-full left-0 right-0 mt-1 bg-white border border-border rounded-xl shadow-xl z-[9999] max-h-[200px] overflow-y-auto';
const SUGGESTION_CLS = 'w-full text-left px-3 py-2.5 text-[13px] text-text hover:bg-primary/5 hover:text-primary transition-colors cursor-pointer border-b border-border/50 last:border-b-0';
const CURRENT_CLS = 'bg-primary/5 text-primary';
const HIGHLIGHT_CLS = 'dadata-highlight';

// One labelled row of the stepped address form. Renders a number badge, title,
// helper text and a state-dependent body (locked / active input / done).
function Field({
  index, title, hint, icon, state, done, doneValue, children,
}: {
  index: number;
  title: string;
  hint: string;
  icon: ReactNode;
  state: 'locked' | 'active' | 'done';
  done?: boolean;
  doneValue?: string;
  children?: ReactNode;
}) {
  const locked = state === 'locked';
  return (
    <div className={`rounded-xl border-[1.5px] p-3 transition-all ${
      locked ? 'border-border/60 bg-gray-50/60 opacity-70'
      : done ? 'border-green-300 bg-green-50/40'
      : 'border-primary/40 bg-white shadow-[0_0_0_3px_rgba(107,165,215,0.06)]'
    }`}>
      <div className="flex items-center gap-2 mb-2">
        <span className={`shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${
          done ? 'bg-green-500 text-white'
          : locked ? 'bg-gray-200 text-muted'
          : 'bg-primary text-white'
        }`}>
          {done ? <Check size={12} strokeWidth={3} /> : locked ? <Lock size={10} /> : index}
        </span>
        <span className={`text-[13px] font-bold ${locked ? 'text-muted' : 'text-text'}`}>{title}</span>
        {!locked && !done && <span className="text-[11px] text-primary font-semibold ml-auto">введите сейчас</span>}
      </div>

      {locked ? (
        <p className="text-[12px] text-muted pl-7">{hint}</p>
      ) : done ? (
        <div className="flex items-center gap-2 pl-7">
          <span className="text-muted">{icon}</span>
          <span className="text-[14px] font-semibold text-text">{doneValue}</span>
        </div>
      ) : (
        <>
          <p className="text-[11px] text-muted mb-2 pl-7">{hint}</p>
          {children}
        </>
      )}
    </div>
  );
}

export default function AddressFields({ value, onChange }: AddressFieldsProps) {
  // Parse existing value into parts
  const parseParts = (v: string) => {
    const p = v.split(', ').map(s => s.trim());
    return { city: p[0] || '', street: p[1] || '', house: p[2] || '', apt: p[3] || '' };
  };

  const initial = parseParts(value);
  const [city, setCity] = useState(initial.city);
  const [street, setStreet] = useState(initial.street);
  const [house, setHouse] = useState(initial.house);
  const [apt, setApt] = useState(initial.apt);

  const [citySug, setCitySug] = useState<DaDataSuggestion<DaDataAddress> | undefined>();
  const [streetSug, setStreetSug] = useState<DaDataSuggestion<DaDataAddress> | undefined>();
  const [houseSug, setHouseSug] = useState<DaDataSuggestion<DaDataAddress> | undefined>();

  // Combine parts and call onChange
  const combine = useCallback((c: string, s: string, h: string, a: string) => {
    const parts = [c, s, h, a].filter(Boolean);
    onChange(parts.join(', '));
  }, [onChange]);

  // City selected — reset everything downstream so a stale street/house can't
  // survive a city change.
  const onCityChange = useCallback((s?: DaDataSuggestion<DaDataAddress>) => {
    if (!s) return;
    setCitySug(s);
    const name = s.data.city || s.data.settlement || s.value;
    setCity(name);
    setStreet(''); setStreetSug(undefined);
    setHouse(''); setHouseSug(undefined);
    setApt('');
    combine(name, '', '', '');
  }, [combine]);

  // Street selected
  const onStreetChange = useCallback((s?: DaDataSuggestion<DaDataAddress>) => {
    if (!s) return;
    setStreetSug(s);
    const name = s.data.street_with_type || s.data.street || s.value;
    setStreet(name);
    setHouse(''); setHouseSug(undefined);
    setApt('');
    combine(city, name, '', '');
  }, [city, combine]);

  // House selected
  const onHouseChange = useCallback((s?: DaDataSuggestion<DaDataAddress>) => {
    if (!s) return;
    setHouseSug(s);
    const h = s.data.house || s.value;
    const block = s.data.block ? ` ${s.data.block_type || 'к'}${s.data.block}` : '';
    const full = h + block;
    setHouse(full);
    combine(city, street, full, apt);
  }, [city, street, apt, combine]);

  // Apartment change (plain input)
  const onAptChange = useCallback((val: string) => {
    setApt(val);
    combine(city, street, house, val);
  }, [city, street, house, combine]);

  // Reset of the editable "city" text box (used to re-pick a city)
  const resetCity = () => {
    setCity(''); setCitySug(undefined);
    setStreet(''); setStreetSug(undefined);
    setHouse(''); setHouseSug(undefined);
    setApt('');
    combine('', '', '', '');
  };
  const resetStreet = () => {
    setStreet(''); setStreetSug(undefined);
    setHouse(''); setHouseSug(undefined);
    setApt('');
    combine(city, '', '', '');
  };
  const resetHouse = () => {
    setHouse(''); setHouseSug(undefined);
    setApt('');
    combine(city, street, '', '');
  };

  // Sync external value changes
  useEffect(() => {
    const p = parseParts(value);
    if (p.city !== city || p.street !== street || p.house !== house || p.apt !== apt) {
      setCity(p.city);
      setStreet(p.street);
      setHouse(p.house);
      setApt(p.apt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Fallback when no DaData token — plain labelled inputs
  if (!DADATA_TOKEN) {
    return (
      <div className="flex flex-col gap-2.5">
        {[
          { icon: <MapPin size={15} />, val: city, set: (v: string) => { setCity(v); combine(v, street, house, apt); }, ph: 'Город' },
          { icon: <Building2 size={15} />, val: street, set: (v: string) => { setStreet(v); combine(city, v, house, apt); }, ph: 'Улица' },
          { icon: <Home size={15} />, val: house, set: (v: string) => { setHouse(v); combine(city, street, v, apt); }, ph: 'Дом' },
          { icon: <DoorOpen size={15} />, val: apt, set: (v: string) => onAptChange(v), ph: 'Квартира' },
        ].map((f, i) => (
          <div key={i} className="relative">
            <span className={ICON_CLS}>{f.icon}</span>
            <input type="text" value={f.val} onChange={e => f.set(e.target.value)} placeholder={f.ph} className={INPUT_CLS} />
          </div>
        ))}
        <p className="text-[10px] text-amber-600 mt-0.5">DaData токен не задан — подсказки адресов недоступны</p>
      </div>
    );
  }

  // City filter locations for street/house fields
  const cityFilter = citySug?.data?.city_fias_id
    ? [{ city_fias_id: citySug.data.city_fias_id }]
    : citySug?.data?.settlement_fias_id
    ? [{ settlement_fias_id: citySug.data.settlement_fias_id }]
    : city ? [{ city }] : [{ country: 'Россия' }];

  const streetFilter = streetSug?.data?.street_fias_id
    ? [{ street_fias_id: streetSug.data.street_fias_id }]
    : cityFilter;

  return (
    <div className="flex flex-col gap-2.5">
      {/* 1 — City */}
      <Field
        index={1}
        title="Город"
        hint="Начните вводить название города и выберите из списка"
        icon={<MapPin size={15} />}
        state={city ? 'done' : 'active'}
        done={!!city}
        doneValue={city}
      >
        <div className="relative">
          <MapPin size={15} className={ICON_CLS} />
          <AddressSuggestions
            token={DADATA_TOKEN}
            value={citySug}
            defaultQuery={city}
            onChange={onCityChange}
            filterFromBound="city"
            filterToBound="city"
            filterLocations={[{ country: 'Россия' }]}
            filterRestrictValue
            inputProps={{ placeholder: 'Только город — напр. Москва', className: INPUT_CLS }}
            containerClassName={CONTAINER_CLS}
            suggestionsClassName={SUGGESTIONS_CLS}
            suggestionClassName={SUGGESTION_CLS}
            currentSuggestionClassName={CURRENT_CLS}
            highlightClassName={HIGHLIGHT_CLS}
            minChars={2}
            delay={100}
          />
        </div>
      </Field>
      {city && <button type="button" onClick={resetCity} className="text-[11px] text-primary font-semibold self-start -mt-1 ml-1 bg-transparent border-none cursor-pointer hover:underline">Изменить город</button>}

      {/* 2 — Street */}
      <Field
        index={2}
        title="Улица"
        hint="Сначала выберите город"
        icon={<Building2 size={15} />}
        state={!city ? 'locked' : street ? 'done' : 'active'}
        done={!!street}
        doneValue={street}
      >
        <div className="relative">
          <Building2 size={15} className={ICON_CLS} />
          <AddressSuggestions
            token={DADATA_TOKEN}
            value={streetSug}
            defaultQuery={street}
            onChange={onStreetChange}
            filterFromBound="street"
            filterToBound="street"
            filterLocations={cityFilter}
            filterRestrictValue
            inputProps={{ placeholder: 'Только улица', className: INPUT_CLS }}
            containerClassName={CONTAINER_CLS}
            suggestionsClassName={SUGGESTIONS_CLS}
            suggestionClassName={SUGGESTION_CLS}
            currentSuggestionClassName={CURRENT_CLS}
            highlightClassName={HIGHLIGHT_CLS}
            minChars={2}
            delay={100}
          />
        </div>
      </Field>
      {street && <button type="button" onClick={resetStreet} className="text-[11px] text-primary font-semibold self-start -mt-1 ml-1 bg-transparent border-none cursor-pointer hover:underline">Изменить улицу</button>}

      {/* 3 — House */}
      <Field
        index={3}
        title="Дом"
        hint="Сначала выберите улицу"
        icon={<Home size={15} />}
        state={!street ? 'locked' : house ? 'done' : 'active'}
        done={!!house}
        doneValue={house}
      >
        <div className="relative">
          <Home size={15} className={ICON_CLS} />
          <AddressSuggestions
            token={DADATA_TOKEN}
            value={houseSug}
            defaultQuery={house}
            onChange={onHouseChange}
            filterFromBound="house"
            filterToBound="house"
            filterLocations={streetFilter}
            filterRestrictValue
            inputProps={{ placeholder: 'Только номер дома', className: INPUT_CLS }}
            containerClassName={CONTAINER_CLS}
            suggestionsClassName={SUGGESTIONS_CLS}
            suggestionClassName={SUGGESTION_CLS}
            currentSuggestionClassName={CURRENT_CLS}
            highlightClassName={HIGHLIGHT_CLS}
            minChars={1}
            delay={80}
          />
        </div>
      </Field>
      {house && <button type="button" onClick={resetHouse} className="text-[11px] text-primary font-semibold self-start -mt-1 ml-1 bg-transparent border-none cursor-pointer hover:underline">Изменить дом</button>}

      {/* 4 — Apartment (optional, free input) */}
      <Field
        index={4}
        title="Квартира"
        hint="Сначала выберите дом"
        icon={<DoorOpen size={15} />}
        state={!houseSug ? 'locked' : 'active'}
      >
        <div className="relative">
          <DoorOpen size={15} className={ICON_CLS} />
          <input
            type="text"
            value={apt}
            onChange={e => onAptChange(e.target.value)}
            placeholder="Квартира / офис (необязательно)"
            className={INPUT_CLS}
          />
        </div>
      </Field>
    </div>
  );
}
