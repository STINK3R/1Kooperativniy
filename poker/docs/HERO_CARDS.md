# Карточки героев РефСейл

52 карты: 12 фракций (по одной на комбинацию игры) и 2 легендарные. Справочник — `includes/hero_cards.php` (`hero_card_definitions()`); при обновлении игры он сам записывается в таблицу `hero_cards`.

## Арт

Пока у карты нет картинки, на ней рисуется значок-эмодзи на фоне цветов фракции. Чтобы поставить ИИ-арт, загрузите его в админке («Покер на костях» → «Карточки» → карта → «Загрузить рисунок») или положите файл `assets/cards/<код>.webp` / `.png` / `.jpg` (вертикальный 3:4, от 600×800, без текста) — карта подхватит его сама. Рамку, имя, редкость и комбинацию рисует вёрстка, поэтому на картинке не должно быть букв.

Общий стиль серии (добавляется к каждому промпту):

> Stylized 3D character, cartoon-realistic, Pixar / Clash Royale style, full body, centered, soft studio light, rich textures, golden rim light, dark emerald gradient background, no text, no letters, no logos, vertical 3:4

Редкость в самом рисунке: обычная — простой образ; редкая — фирменный атрибут; эпическая — драматичный свет и аура; легендарная — золотое сияние и геройская поза.

## Правила (кратко)

**Паки**
- 5 карт раз в 7 дней, неоткрытый пак — максимум один. Шансы слота: обычная 60%, редкая 28%,
  эпическая 10%, легендарная 2%.
- В каждом паке минимум одна новая карта (пока коллекция не полная), не реже чем раз в 3 пака —
  редкая или выше. Дубли сгорают.

**Бой на карты**
- 1 на 1, 12 раундов. Монетная ставка работает как обычно.
- Игрок берёт колоду **от 1 до 5 карт**. Каждая карта усиливает свою комбинацию; легендарной
  игрок сам назначает комбинацию.
- Соперник видит только число карт. Комбинации открываются после партии.
- Проигравший отдаёт **2 карты** (одну, если в колоде была одна): сначала те, которых у победителя
  нет. Повторы не накапливаются. Остальные карты возвращаются.
- Ничья и отмена — все карты возвращаются. Выход из партии — поражение.

**Тренировка с ИИ**
- Лобби → «С ИИ» → «На карты». Те же правила и та же удача, но карты после партии остаются у
  игрока, а коллекция не блокируется на время боя. Кому не хватает карт на колоду, тому игра даёт
  пробные (подпись «Пробная»): в коллекцию они не попадают.
- Колода ИИ равна колоде игрока по числу карт и редкости, комбинации у неё другие.

**Удача героя**
- Один раз в школе и один раз в основной части. С шансом p бросок делается дважды и остаётся
  лучший: для комбинации карты, пока она открыта и идёт её этап, иначе — по лучшим очкам среди
  свободных строк.
- Если в колоде несколько подходящих комбинаций, игрок выбирает, на какую потратить удачу.
- p складывается из трёх частей, потолок 48%:
  - карты колоды на эту комбинацию: самая сильная даёт базу (обычная 10%, редкая 16%, эпическая
    24%, легендарная 20%), каждая следующая добавляет по редкости (обычная 6%, редкая 9%,
    эпическая 12%);
  - до трёх лучших других карт той же фракции из коллекции (обычная +3%, редкая +5%, эпическая +7%);
  - +3% за каждую легендарную в коллекции.

**Паки за друга**
- Личная ссылка `/poker/invite.php?c=КОД` (кнопка «Позовите друга»). За нового игрока — 2 пака.
- Не засчитываются: тот, кто уже в игре, и второй аккаунт из браузера, где в игру уже входили.
  Не больше 10 оплаченных друзей в месяц. Всё меняется в админке: «Настройки» → «Приглашения друзей».

**Полная коллекция**: титул «Коллекционер РефСейл», золотая рамка аватара и эффект ника
«Коллекционер». Награда остаётся навсегда.

Это значения по умолчанию. Все числа меняются в админке: «Покер на костях» → «Карточки» → «Баланс».

## Бонусы на обороте

Админка кооператива → «Покер на костях» → «Карточки» → карта → «Положить бонус на оборот».

- «Сохранить правки» меняет текст, картинку или срок того же бонуса: у игроков он остаётся.
- «Заменить новым» кладёт другой бонус: у всех, кто получал прежний, карта остаётся без
  бонуса, даже если они проиграют её и вернут. Новый достаётся тем, у кого бонуса с этой
  карты ещё не было.
- Бонус закреплён за игроком с момента, когда игра впервые его показала (пак, итог партии
  или коллекция). Проиграл карту — код больше не виден.
- Игрок может сфотографировать код, поэтому число применений ограничивает сам магазин.
  Размещайте свои скидки и коды, которые магазин разрешил раздавать.

## Стражи порядка · усиливает: Единицы

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `guards_patrol` | Патрульный Прохор | Обычная | Anthropomorphic hero character: a friendly patrol officer made of a flashlight, neutral navy uniform without insignia, whistle on a cord, simple friendly look |
| `guards_rescuer` | Спасатель Феникс | Обычная | Anthropomorphic hero character: a brave rescuer shaped like a fire extinguisher, orange-and-navy rescue gear without insignia, phoenix feather on the helmet, simple friendly look |
| `guards_inspector` | Инспектор Сертификат | Обычная | Anthropomorphic hero character: a strict but kind quality inspector made of a clipboard with a stamp, neutral grey suit, magnifier in a pocket, simple friendly look |
| `guards_detective` | Следователь Лупа | Редкая | Anthropomorphic hero character: a sharp detective made of a magnifying glass, trench coat, notebook, evidence boxes around, with a signature accessory |
| `guards_agent` | Агент Тень | Редкая | Anthropomorphic hero character: a mysterious secret agent made of a shadow silhouette, black suit and sunglasses, earpiece, no emblems, with a signature accessory |
| `guards_commander` | Командир Броня | Эпическая | Anthropomorphic hero character: a heroic commander made of a polished shield, neutral dark armor without insignia, cape, dramatic blue aura, dramatic lighting and a glowing aura |

## Фрукты · усиливает: Двойки

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `fruits_mandarin` | Мандаринка | Обычная | Anthropomorphic hero character: a cheerful tangerine girl with green leaf hair clip, festive scarf, simple friendly look |
| `fruits_pomegranate` | Гранатыч | Обычная | Anthropomorphic hero character: a jolly pomegranate grandpa with a crown-shaped top, ruby seeds sparkling inside, simple friendly look |
| `fruits_dragonfruit` | Драгоша | Редкая | Anthropomorphic hero character: a playful pink dragon fruit with small dragon wings and scaly green tips, breathing a tiny sweet flame, with a signature accessory |
| `fruits_mango` | Манго Маэстро | Эпическая | Anthropomorphic hero character: an elegant mango conductor in a tailcoat with a baton, tropical fruits orchestra behind, dramatic golden aura, dramatic lighting and a glowing aura |

## Заморозка · усиливает: Тройки

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `frozen_nuggets` | Нагги Наггетс | Обычная | Anthropomorphic hero character: a crispy chicken nugget buddy with frosty breath, sporty hoodie, simple friendly look |
| `frozen_pollock` | Минтай Мороз | Обычная | Anthropomorphic hero character: a wise frozen fish grandpa with an icy beard and fishing rod, simple friendly look |
| `frozen_steak` | Стейк Айсберг | Редкая | Anthropomorphic hero character: a confident marbled steak with an ice crystal armor and a frost sword, with a signature accessory |
| `frozen_permafrost` | Король Мерзлоты | Эпическая | Anthropomorphic hero character: a majestic ice-cube king with a frozen crown, blizzard cape, dramatic icy aura, dramatic lighting and a glowing aura |

## Уходовая косметика · усиливает: Четвёрки

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `care_tube` | Тюбик Тоша | Обычная | Anthropomorphic hero character: a cute cream tube boy with a pump cap hat, soft pastel colors, simple friendly look |
| `care_mask` | Маска Маша | Обычная | Anthropomorphic hero character: a relaxed sheet-mask girl with cucumber slices, bathrobe and towel turban, simple friendly look |
| `care_serum` | Сыворотка Сия | Редкая | Anthropomorphic hero character: a glowing serum bottle heroine with a dropper wand, shimmering droplets, with a signature accessory |
| `care_retinol` | Профессор Ретинол | Эпическая | Anthropomorphic hero character: a genius scientist made of an amber skincare jar, lab coat, glowing formula, dramatic aura, dramatic lighting and a glowing aura |

## Парфюмерия · усиливает: Пятёрки

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `perfume_flacon` | Флакон Флёр | Обычная | Anthropomorphic hero character: a graceful perfume bottle girl with a flower-petal dress and a scent trail, simple friendly look |
| `perfume_neroli` | Мадам Нероли | Обычная | Anthropomorphic hero character: an elegant citrus-blossom lady perfume bottle in an orange grove, simple friendly look |
| `perfume_patchouli` | Барон Пачули | Редкая | Anthropomorphic hero character: a mysterious baron perfume bottle with a top hat and dark green leaves swirling, with a signature accessory |
| `perfume_oud` | Сэр Уд | Эпическая | Anthropomorphic hero character: a regal oriental perfume bottle knight in gold, wooden oud smoke swirling, dramatic aura, dramatic lighting and a glowing aura |

## Часы ручной работы · усиливает: Шестёрки

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `clocks_hodiki` | Ходики | Обычная | Anthropomorphic hero character: a cheerful wall clock with pendulum legs and painted flowers, simple friendly look |
| `clocks_cuckoo` | Кукушкин | Обычная | Anthropomorphic hero character: a carved wooden cuckoo clock character with a little bird popping out, simple friendly look |
| `clocks_painter` | Маэстро Роспись | Редкая | Anthropomorphic hero character: an artist hand-painting an ornate clock face, beret, fine brush, colorful folk patterns, with a signature accessory |
| `clocks_timekeeper` | Хранитель Времени | Эпическая | Anthropomorphic hero character: a mystical guardian made of an ornate hand-painted wall clock, golden gears floating, dramatic aura, dramatic lighting and a glowing aura |

## Фракция покера · усиливает: Покер

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `poker_cube` | Кубик Куб | Обычная | Anthropomorphic hero character: a lively white dice cube character with pips as freckles, simple friendly look |
| `poker_croupier` | Крупье Фишкин | Обычная | Anthropomorphic hero character: a smart casino chip croupier with a bow tie and a dice cup, simple friendly look |
| `poker_luck` | Леди Удача | Редкая | Anthropomorphic hero character: a charming lady of luck with a four-leaf clover, golden dice earrings, with a signature accessory |
| `poker_king` | Король Покера | Эпическая | Anthropomorphic hero character: a mighty dice king on an emerald felt throne, crown, five identical dice glowing, dramatic aura, dramatic lighting and a glowing aura |

## Ювелирка · усиливает: Каре

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `jewelry_earring` | Серёжка Искра | Обычная | Anthropomorphic hero character: a sparkling earring fairy with diamond drops, simple friendly look |
| `jewelry_ring` | Кольцо Колечкин | Обычная | Anthropomorphic hero character: a smart gold ring student with a gem hat and round glasses, simple friendly look |
| `jewelry_necklace` | Колье Королева | Редкая | Anthropomorphic hero character: a queen made of a necklace with four matching gemstones, with a signature accessory |
| `jewelry_diamond` | Бриллиант Каре | Эпическая | Anthropomorphic hero character: a heroic cut diamond warrior with prismatic light beams, dramatic aura, dramatic lighting and a glowing aura |

## Люкс · усиливает: Фул-хаус

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `luxury_glasses` | Очки Гламур | Обычная | Anthropomorphic hero character: stylish designer sunglasses character with a golden frame, no logos, simple friendly look |
| `luxury_phone` | Смартфон Платина | Обычная | Anthropomorphic hero character: a luxury platinum smartphone character with gem-studded edges, no logos, simple friendly look |
| `luxury_bag` | Сумочка Шик | Редкая | Anthropomorphic hero character: a chic leather handbag diva with a golden clasp, no logos, with a signature accessory |
| `luxury_count` | Граф Бриллиант | Эпическая | Anthropomorphic hero character: an aristocratic count made of a diamond-encrusted wristwatch, monocle, velvet cape, no logos, dramatic aura, dramatic lighting and a glowing aura |

## Доставка из Китая · усиливает: Длинный стрит

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `delivery_truck` | Фура Дальнобой | Обычная | Anthropomorphic hero character: a friendly long-haul truck character with a cap, cargo container trailer, simple friendly look |
| `delivery_plane` | Самолёт Экспресс | Обычная | Anthropomorphic hero character: a speedy cargo plane character with aviator goggles and parcels, simple friendly look |
| `delivery_ship` | Корабль Контейнер | Редкая | Anthropomorphic hero character: a sturdy container ship captain character stacked with colorful containers, ocean waves, with a signature accessory |
| `delivery_master` | Мастер Ли | Эпическая | Anthropomorphic hero character: a wise respectful logistics master with a glowing route map and a lantern, parcels floating, dramatic aura, no stereotypes, dramatic lighting and a glowing aura |

## Красивые номера и тарифы · усиливает: Короткий стрит

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `numbers_sim` | Симка Сёма | Обычная | Anthropomorphic hero character: a cute SIM card character with a gold chip face and signal bars, simple friendly look |
| `numbers_unlimited` | Безлимитыч | Обычная | Anthropomorphic hero character: an energetic infinity-symbol character surfing on data streams, simple friendly look |
| `numbers_777` | Мистер 777 | Редкая | Anthropomorphic hero character: a slick SIM card gentleman with a golden 777 number on the chest, with a signature accessory |
| `numbers_platinum` | Платиновый Тариф | Эпическая | Anthropomorphic hero character: a premium platinum tariff hero holding unlimited minutes, SMS and data icons, dramatic aura, dramatic lighting and a glowing aura |

## Миллион в бутылке · усиливает: Любая

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `million_banknote` | Купюрка | Обычная | Anthropomorphic hero character: a rolled banknote character peeking out of a glass bottle, simple friendly look |
| `million_capital` | Бутыль Капитал | Обычная | Anthropomorphic hero character: a confident glass bottle stuffed with shredded money, golden cork hat, simple friendly look |
| `million_vase` | Ваза Фортуна | Редкая | Anthropomorphic hero character: a lucky souvenir vase filled with cut money, glowing ornaments, with a signature accessory |
| `million_millionaire` | Миллионер в Бутылке | Эпическая | Anthropomorphic hero character: a genie-like millionaire emerging from a money-filled bottle, golden coins swirling, dramatic aura, dramatic lighting and a glowing aura |

## Легенды РефСейл · усиливает: любая на выбор

| Код | Герой | Редкость | Промпт (образ героя) |
|---|---|---|---|
| `legend_promocodus` | Промокодус | Легендарная | Anthropomorphic hero character: a legendary hero made of a glowing golden promo code ticket, cape, golden radiance, heroic pose, golden radiance, heroic pose, epic composition |
| `legend_courier` | Курьер Молния | Легендарная | Anthropomorphic hero character: a legendary lightning-fast courier with a glowing parcel, lightning trail, golden radiance, heroic pose, golden radiance, heroic pose, epic composition |

