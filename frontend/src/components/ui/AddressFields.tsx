import { useState, useCallback, useEffect } from 'react';
import { AddressSuggestions, type DaDataAddress, type DaDataSuggestion } from 'react-dadata';
import 'react-dadata/dist/react-dadata.css';
import { MapPin, Building2, Home, DoorOpen } from 'lucide-react';

const DADATA_TOKEN = import.meta.env.VITE_DADATA_TOKEN || '4db52c4e2258e21b8db04e7b9b49ccd2805298c0';

interface AddressFieldsProps {
  value: string;
  onChange: (value: string) => void;
}

const INPUT_CLS = 'w-full pl-9 pr-3 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]';
const INPUT_DISABLED_CLS = 'w-full pl-9 pr-3 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-muted bg-gray-50 cursor-not-allowed font-[inherit] opacity-60';
const ICON_CLS = 'absolute left-3 top-3 text-muted pointer-events-none z-10';
const CONTAINER_CLS = 'relative';
const SUGGESTIONS_CLS = 'absolute top-full left-0 right-0 mt-1 bg-white border border-border rounded-xl shadow-xl z-[9999] max-h-[200px] overflow-y-auto';
const SUGGESTION_CLS = 'w-full text-left px-3 py-2.5 text-[13px] text-text hover:bg-primary/5 hover:text-primary transition-colors cursor-pointer border-b border-border/50 last:border-b-0';
const CURRENT_CLS = 'bg-primary/5 text-primary';
const HIGHLIGHT_CLS = 'dadata-highlight';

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

  // City selected
  const onCityChange = useCallback((s?: DaDataSuggestion<DaDataAddress>) => {
    if (!s) return;
    setCitySug(s);
    const name = s.data.city || s.data.settlement || s.value;
    setCity(name);
    // Reset dependent fields
    setStreet('');
    setStreetSug(undefined);
    setHouse('');
    setHouseSug(undefined);
    combine(name, '', '', apt);
  }, [apt, combine]);

  // Street selected
  const onStreetChange = useCallback((s?: DaDataSuggestion<DaDataAddress>) => {
    if (!s) return;
    setStreetSug(s);
    const name = s.data.street_with_type || s.data.street || s.value;
    setStreet(name);
    // Reset house
    setHouse('');
    setHouseSug(undefined);
    combine(city, name, '', apt);
  }, [city, apt, combine]);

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

  // Fallback when no DaData token
  if (!DADATA_TOKEN) {
    return (
      <div>
        <div className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
          {[
            { icon: <MapPin size={15} />, val: city, set: (v: string) => { setCity(v); combine(v, street, house, apt); }, ph: 'Город *' },
            { icon: <Building2 size={15} />, val: street, set: (v: string) => { setStreet(v); combine(city, v, house, apt); }, ph: 'Улица *' },
            { icon: <Home size={15} />, val: house, set: (v: string) => { setHouse(v); combine(city, street, v, apt); }, ph: 'Дом *' },
            { icon: <DoorOpen size={15} />, val: apt, set: (v: string) => onAptChange(v), ph: 'Квартира' },
          ].map((f, i) => (
            <div key={i} className="relative">
              <span className={ICON_CLS}>{f.icon}</span>
              <input type="text" value={f.val} onChange={e => f.set(e.target.value)} placeholder={f.ph} className={INPUT_CLS} />
            </div>
          ))}
        </div>
        <p className="text-[10px] text-amber-600 mt-1.5">DaData токен не задан — подсказки адресов недоступны</p>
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
    <div>
    <p className="text-[10px] text-muted mb-2 leading-relaxed">Выбирайте адрес из подсказок — начните вводить и выберите из списка</p>
    <div className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
      {/* City */}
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
          inputProps={{ placeholder: 'Город *', className: INPUT_CLS }}
          containerClassName={CONTAINER_CLS}
          suggestionsClassName={SUGGESTIONS_CLS}
          suggestionClassName={SUGGESTION_CLS}
          currentSuggestionClassName={CURRENT_CLS}
          highlightClassName={HIGHLIGHT_CLS}
          minChars={2}
          delay={100}
        />
      </div>

      {/* Street — disabled until city is selected */}
      <div className="relative">
        <Building2 size={15} className={ICON_CLS} />
        {!city ? (
          <input type="text" disabled placeholder="Сначала выберите город" className={INPUT_DISABLED_CLS} />
        ) : (
          <AddressSuggestions
            token={DADATA_TOKEN}
            value={streetSug}
            defaultQuery={street}
            onChange={onStreetChange}
            filterFromBound="street"
            filterToBound="street"
            filterLocations={cityFilter}
            filterRestrictValue
            inputProps={{ placeholder: 'Улица *', className: INPUT_CLS }}
            containerClassName={CONTAINER_CLS}
            suggestionsClassName={SUGGESTIONS_CLS}
            suggestionClassName={SUGGESTION_CLS}
            currentSuggestionClassName={CURRENT_CLS}
            highlightClassName={HIGHLIGHT_CLS}
            minChars={2}
            delay={100}
          />
        )}
      </div>

      {/* House — disabled until street is selected */}
      <div className="relative">
        <Home size={15} className={ICON_CLS} />
        {!street ? (
          <input type="text" disabled placeholder="Сначала выберите улицу" className={INPUT_DISABLED_CLS} />
        ) : (
          <AddressSuggestions
            token={DADATA_TOKEN}
            value={houseSug}
            defaultQuery={house}
            onChange={onHouseChange}
            filterFromBound="house"
            filterToBound="house"
            filterLocations={streetFilter}
            filterRestrictValue
            inputProps={{ placeholder: 'Дом *', className: INPUT_CLS }}
            containerClassName={CONTAINER_CLS}
            suggestionsClassName={SUGGESTIONS_CLS}
            suggestionClassName={SUGGESTION_CLS}
            currentSuggestionClassName={CURRENT_CLS}
            highlightClassName={HIGHLIGHT_CLS}
            minChars={1}
            delay={80}
          />
        )}
      </div>

      {/* Apartment — disabled until house is selected from suggestions */}
      <div className="relative">
        <DoorOpen size={15} className={ICON_CLS} />
        {!houseSug ? (
          <input type="text" disabled placeholder="Сначала выберите дом" className={INPUT_DISABLED_CLS} />
        ) : (
          <input
            type="text"
            value={apt}
            onChange={e => onAptChange(e.target.value)}
            placeholder="Квартира"
            className={INPUT_CLS}
          />
        )}
      </div>
    </div>
    </div>
  );
}
