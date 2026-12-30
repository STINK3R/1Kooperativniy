<?php
declare(strict_types=1);

/**
 * Карточки героев РефСейл.
 *
 * Коллекция из 52 карт: 12 фракций (по одной на каждую комбинацию игры) и
 * 2 легендарные. Карта у игрока хранится максимум в одном экземпляре. Перед
 * партией на 12 раундов один на один игрок собирает боевую колоду — от одной до
 * пяти карт. Каждая усиливает свою комбинацию, карты одной комбинации складывают
 * шанс. «Удача героя» работает один раз за школу и один раз за покерную часть:
 * бросок делается дважды и остаётся лучший вариант. Проигравший отдаёт победителю
 * две карты из колоды, остальные возвращаются; если такая карта у победителя уже
 * есть, она сгорает.
 *
 * Справочник живёт здесь и при обновлении игры записывается в таблицу
 * hero_cards (по коду карты), чтобы у ставок и коллекций были внешние ключи.
 */

const HERO_COLLECTOR_STYLE = 'Коллекционер РефСейл';
const HERO_ART_EXTENSIONS = ['webp', 'png', 'jpg'];

/** Значения баланса по умолчанию. Всё меняется в админке (раздел «Карточки героев»). */
function hero_balance_defaults(): array
{
    return [
        'hero_cards_enabled' => 1,
        'hero_pack_size' => 5,
        'hero_pack_interval_days' => 7,
        'hero_pack_pity' => 3,
        'hero_luck_cap' => 85,
        'hero_legend_bonus' => 3,
        'hero_weight_common' => 60, 'hero_weight_rare' => 28, 'hero_weight_epic' => 10, 'hero_weight_legendary' => 2,
        'hero_base_common' => 30, 'hero_base_rare' => 40, 'hero_base_epic' => 52, 'hero_base_legendary' => 45,
        'hero_support_common' => 4, 'hero_support_rare' => 6, 'hero_support_epic' => 8,
        // Боевая колода: сколько карт можно взять, сколько отдаёт проигравший,
        // сколько раз за этап работает удача и сколько добавляет вторая и следующие
        // карты той же комбинации, если они тоже в колоде.
        'hero_deck_max' => 5, 'hero_loss_cards' => 2, 'hero_luck_uses' => 1,
        'hero_deck_common' => 12, 'hero_deck_rare' => 16, 'hero_deck_epic' => 20, 'hero_deck_legendary' => 20,
        // Сколько лишних попыток делает карта, когда помогает броску, и сколько — кнопка «Удача»
        'hero_help_rolls' => 2, 'hero_luck_rolls' => 5,
    ];
}

/** Пределы для каждого значения баланса: [min, max]. */
function hero_balance_limits(): array
{
    $limits = ['hero_cards_enabled' => [0, 1], 'hero_pack_size' => [3, 10], 'hero_pack_interval_days' => [1, 60], 'hero_pack_pity' => [0, 20], 'hero_luck_cap' => [5, 90], 'hero_legend_bonus' => [0, 20]];
    $limits += ['hero_deck_max' => [1, 5], 'hero_loss_cards' => [1, 5], 'hero_luck_uses' => [1, 3], 'hero_help_rolls' => [1, 4], 'hero_luck_rolls' => [1, 6]];
    foreach (['common', 'rare', 'epic', 'legendary'] as $r) {
        $limits['hero_deck_' . $r] = [0, 60];
        $limits['hero_weight_' . $r] = [0, 1000];
        $limits['hero_base_' . $r] = [0, 90];
        if ($r !== 'legendary') $limits['hero_support_' . $r] = [0, 40];
    }
    return $limits;
}

function hero_setting(string $key): int
{
    $defaults = hero_balance_defaults();
    [$min, $max] = hero_balance_limits()[$key] ?? [0, 1000000];
    return setting_int($key, (int)($defaults[$key] ?? 0), $min, $max);
}

function hero_cards_enabled(): bool { return hero_setting('hero_cards_enabled') === 1; }
function hero_pack_size(): int { return hero_setting('hero_pack_size'); }
function hero_pack_interval_days(): int { return hero_setting('hero_pack_interval_days'); }
function hero_luck_cap(): int { return hero_setting('hero_luck_cap'); }
function hero_deck_max(): int { return hero_setting('hero_deck_max'); }
function hero_loss_cards(): int { return min(hero_setting('hero_loss_cards'), hero_deck_max()); }
function hero_luck_uses(): int { return hero_setting('hero_luck_uses'); }
function hero_luck_rolls(): int { return hero_setting('hero_luck_rolls'); }

function hero_rarity_meta(): array
{
    // base: сила, если поставлена эта карта; support: вклад этой карты, если
    // она лежит в коллекции, а поставлена другая карта той же фракции.
    // Поставленная карта весит больше, чем такая же в коллекции: при равной
    // сумме «эпическая + обычные» сильнее, чем «обычная + эпическая».
    $names = ['common' => 'Обычная', 'rare' => 'Редкая', 'epic' => 'Эпическая', 'legendary' => 'Легендарная'];
    $meta = [];
    foreach ($names as $key => $name) {
        $meta[$key] = [
            'name' => $name,
            'base' => hero_setting('hero_base_' . $key),
            'support' => $key === 'legendary' ? 0 : hero_setting('hero_support_' . $key),
            'deck' => hero_setting('hero_deck_' . $key),
            'weight' => hero_setting('hero_weight_' . $key),
        ];
    }
    return $meta;
}

function hero_rarity_name(string $rarity): string
{
    return hero_rarity_meta()[$rarity]['name'] ?? 'Обычная';
}

function hero_factions(): array
{
    return [
        'guards' => ['name' => 'Стражи порядка', 'combo' => 'ones', 'a' => '#3E6DB5', 'b' => '#101D38', 'icon' => '🛡️'],
        'fruits' => ['name' => 'Фрукты', 'combo' => 'twos', 'a' => '#F39A2E', 'b' => '#6E2410', 'icon' => '🥭'],
        'frozen' => ['name' => 'Заморозка', 'combo' => 'threes', 'a' => '#7CCBEA', 'b' => '#10324D', 'icon' => '❄️'],
        'care' => ['name' => 'Уходовая косметика', 'combo' => 'fours', 'a' => '#F0A9C6', 'b' => '#5E1E3F', 'icon' => '🧴'],
        'perfume' => ['name' => 'Парфюмерия', 'combo' => 'fives', 'a' => '#B996E6', 'b' => '#34195A', 'icon' => '🌸'],
        'clocks' => ['name' => 'Часы ручной работы', 'combo' => 'sixes', 'a' => '#DDA65E', 'b' => '#43270F', 'icon' => '🕰️'],
        'poker' => ['name' => 'Фракция покера', 'combo' => 'poker', 'a' => '#35B172', 'b' => '#0A3622', 'icon' => '🎲'],
        'jewelry' => ['name' => 'Ювелирка', 'combo' => 'four_kind', 'a' => '#86E3D8', 'b' => '#0E4446', 'icon' => '💍'],
        'luxury' => ['name' => 'Люкс', 'combo' => 'full_house', 'a' => '#EBC66B', 'b' => '#35260A', 'icon' => '💎'],
        'delivery' => ['name' => 'Доставка из Китая', 'combo' => 'large_straight', 'a' => '#E8634F', 'b' => '#46120E', 'icon' => '🚢'],
        'numbers' => ['name' => 'Красивые номера и тарифы', 'combo' => 'small_straight', 'a' => '#55B9FF', 'b' => '#0C2852', 'icon' => '📶'],
        'million' => ['name' => 'Миллион в бутылке', 'combo' => 'chance', 'a' => '#86CC74', 'b' => '#1B431D', 'icon' => '💰'],
        'legend' => ['name' => 'Легенды РефСейл', 'combo' => null, 'a' => '#FFE08A', 'b' => '#5A3B06', 'icon' => '⚡'],
    ];
}

/**
 * Справочник героев: код => [фракция, имя, редкость, значок, описание, образ для ИИ-арта].
 * Порядок внутри фракции — по редкости.
 *
 * Школа — лестница: единицы, двойки и тройки собрать легко, четвёрки труднее, а пятёрки
 * и шестёрки редкие. Сила карт у них одна, но лишняя шестёрка приносит вшестеро больше
 * очков, чем лишняя единица, поэтому дорогие строки и достаются реже.
 */
function hero_card_definitions(): array
{
    $c = 'common'; $r = 'rare'; $e = 'epic'; $l = 'legendary';
    return [
        // Стражи порядка — Единицы. Шесть героев, без названий и символики реальных ведомств.
        'guards_patrol' => ['guards', 'Патрульный Прохор', $c, '🔦', 'Обходит район с фонарём и всегда приходит вовремя.', 'a friendly patrol officer made of a flashlight, neutral navy uniform without insignia, whistle on a cord'],
        'guards_rescuer' => ['guards', 'Спасатель Феникс', $c, '🧯', 'Первым идёт туда, где жарко, и последним уходит.', 'a brave rescuer shaped like a fire extinguisher, orange-and-navy rescue gear without insignia, phoenix feather on the helmet'],
        'guards_inspector' => ['guards', 'Инспектор Сертификат', $c, '📋', 'Проверит каждую печать и каждую партию товара.', 'a strict but kind quality inspector made of a clipboard with a stamp, neutral grey suit, magnifier in a pocket'],
        'guards_detective' => ['guards', 'Следователь Лупа', $r, '🔍', 'Найдёт истину даже на дне пустой коробки.', 'a sharp detective made of a magnifying glass, trench coat, notebook, evidence boxes around'],
        'guards_agent' => ['guards', 'Агент Тень', $r, '🕶️', 'Его никто не видел, а он видел всех.', 'a mysterious secret agent made of a shadow silhouette, black suit and sunglasses, earpiece, no emblems'],
        'guards_commander' => ['guards', 'Командир Броня', $e, '🛡️', 'Непробиваемый командир сводного отряда.', 'a heroic commander made of a polished shield, neutral dark armor without insignia, cape, dramatic blue aura'],
        // Фрукты — Двойки.
        'fruits_mandarin' => ['fruits', 'Мандаринка', $c, '🍊', 'Самая солнечная в любой новогодней коробке.', 'a cheerful tangerine girl with green leaf hair clip, festive scarf'],
        'fruits_pomegranate' => ['fruits', 'Гранатыч', $c, '🍎', 'Внутри — сотня рубинов и ни одного секрета.', 'a jolly pomegranate grandpa with a crown-shaped top, ruby seeds sparkling inside'],
        'fruits_dragonfruit' => ['fruits', 'Драгоша', $r, '🐉', 'Драгон-фрукт с характером настоящего дракона.', 'a playful pink dragon fruit with small dragon wings and scaly green tips, breathing a tiny sweet flame'],
        'fruits_mango' => ['fruits', 'Манго Маэстро', $e, '🥭', 'Дирижирует оркестром из тропических вкусов.', 'an elegant mango conductor in a tailcoat with a baton, tropical fruits orchestra behind, dramatic golden aura'],
        // Заморозка — Тройки.
        'frozen_nuggets' => ['frozen', 'Нагги Наггетс', $c, '🍗', 'Хрустящий весельчак из морозилки.', 'a crispy chicken nugget buddy with frosty breath, sporty hoodie'],
        'frozen_pollock' => ['frozen', 'Минтай Мороз', $c, '🐟', 'Рыбный дед, который приносит холод и улов.', 'a wise frozen fish grandpa with an icy beard and fishing rod'],
        'frozen_steak' => ['frozen', 'Стейк Айсберг', $r, '🥩', 'Мраморный, ледяной и очень уверенный в себе.', 'a confident marbled steak with an ice crystal armor and a frost sword'],
        'frozen_permafrost' => ['frozen', 'Король Мерзлоты', $e, '🧊', 'Правит всем, что хранится при минус восемнадцати.', 'a majestic ice-cube king with a frozen crown, blizzard cape, dramatic icy aura'],
        // Уходовая косметика — Четвёрки.
        'care_tube' => ['care', 'Тюбик Тоша', $c, '🧴', 'Всегда под рукой и всегда в хорошем настроении.', 'a cute cream tube boy with a pump cap hat, soft pastel colors'],
        'care_mask' => ['care', 'Маска Маша', $r, '🧖', 'Десять минут — и лицо как после отпуска.', 'a relaxed sheet-mask girl with cucumber slices, bathrobe and towel turban'],
        'care_serum' => ['care', 'Сыворотка Сия', $r, '💧', 'Одна капля — и сияние на весь вечер.', 'a glowing serum bottle heroine with a dropper wand, shimmering droplets'],
        'care_retinol' => ['care', 'Профессор Ретинол', $e, '🧪', 'Учёный, который знает формулу молодости.', 'a genius scientist made of an amber skincare jar, lab coat, glowing formula, dramatic aura'],
        // Парфюмерия — Пятёрки.
        'perfume_flacon' => ['perfume', 'Флакон Флёр', $r, '🌸', 'Лёгкий шлейф, который запоминают все.', 'a graceful perfume bottle girl with a flower-petal dress and a scent trail'],
        'perfume_neroli' => ['perfume', 'Мадам Нероли', $r, '🍋', 'Цветочная дама из апельсиновой рощи.', 'an elegant citrus-blossom lady perfume bottle in an orange grove'],
        'perfume_patchouli' => ['perfume', 'Барон Пачули', $e, '🌿', 'Глубокий, загадочный и немного дерзкий.', 'a mysterious baron perfume bottle with a top hat and dark green leaves swirling'],
        'perfume_oud' => ['perfume', 'Сэр Уд', $e, '🪵', 'Король восточных ароматов в золотом флаконе.', 'a regal oriental perfume bottle knight in gold, wooden oud smoke swirling, dramatic aura'],
        // Часы ручной работы — Шестёрки.
        'clocks_hodiki' => ['clocks', 'Ходики', $r, '⏰', 'Тикают бодро и никогда не опаздывают.', 'a cheerful wall clock with pendulum legs and painted flowers'],
        'clocks_cuckoo' => ['clocks', 'Кукушкин', $e, '🐦', 'Кукует ровно в срок, ни секундой позже.', 'a carved wooden cuckoo clock character with a little bird popping out'],
        'clocks_painter' => ['clocks', 'Маэстро Роспись', $e, '🎨', 'Расписывает циферблаты тонкой кистью вручную.', 'an artist hand-painting an ornate clock face, beret, fine brush, colorful folk patterns'],
        'clocks_timekeeper' => ['clocks', 'Хранитель Времени', $e, '🕰️', 'Его часы идут даже тогда, когда всё остановилось.', 'a mystical guardian made of an ornate hand-painted wall clock, golden gears floating, dramatic aura'],
        // Фракция покера — Покер.
        'poker_cube' => ['poker', 'Кубик Куб', $c, '🎲', 'Шесть граней — шесть настроений.', 'a lively white dice cube character with pips as freckles'],
        'poker_croupier' => ['poker', 'Крупье Фишкин', $c, '🪙', 'Знает каждого игрока за столом по броску.', 'a smart casino chip croupier with a bow tie and a dice cup'],
        'poker_luck' => ['poker', 'Леди Удача', $r, '🍀', 'Улыбается тем, кто не боится рисковать.', 'a charming lady of luck with a four-leaf clover, golden dice earrings'],
        'poker_king' => ['poker', 'Король Покера', $e, '👑', 'Пять одинаковых — его любимое число.', 'a mighty dice king on an emerald felt throne, crown, five identical dice glowing, dramatic aura'],
        // Ювелирка — Каре.
        'jewelry_earring' => ['jewelry', 'Серёжка Искра', $c, '✨', 'Сверкает так, что слепит соперников.', 'a sparkling earring fairy with diamond drops'],
        'jewelry_ring' => ['jewelry', 'Кольцо Колечкин', $c, '💍', 'Круглый отличник ювелирной школы.', 'a smart gold ring student with a gem hat and round glasses'],
        'jewelry_necklace' => ['jewelry', 'Колье Королева', $r, '📿', 'Носит сразу четыре камня — каре.', 'a queen made of a necklace with four matching gemstones'],
        'jewelry_diamond' => ['jewelry', 'Бриллиант Каре', $e, '💎', 'Безупречная огранка, безупречная игра.', 'a heroic cut diamond warrior with prismatic light beams, dramatic aura'],
        // Люкс — Фул-хаус. Без реальных брендов.
        'luxury_glasses' => ['luxury', 'Очки Гламур', $c, '👓', 'Видит мир через стёкла премиум-класса.', 'stylish designer sunglasses character with a golden frame, no logos'],
        'luxury_phone' => ['luxury', 'Смартфон Платина', $c, '📱', 'Корпус из платины, звонки только по делу.', 'a luxury platinum smartphone character with gem-studded edges, no logos'],
        'luxury_bag' => ['luxury', 'Сумочка Шик', $r, '👜', 'В ней помещается целое состояние.', 'a chic leather handbag diva with a golden clasp, no logos'],
        'luxury_count' => ['luxury', 'Граф Бриллиант', $e, '⌚', 'Часы в бриллиантах и манеры аристократа.', 'an aristocratic count made of a diamond-encrusted wristwatch, monocle, velvet cape, no logos, dramatic aura'],
        // Доставка из Китая — Длинный стрит.
        'delivery_truck' => ['delivery', 'Фура Дальнобой', $c, '🚚', 'Тысячи километров без единой царапины.', 'a friendly long-haul truck character with a cap, cargo container trailer'],
        'delivery_plane' => ['delivery', 'Самолёт Экспресс', $c, '✈️', 'Доставит быстрее, чем вы успеете соскучиться.', 'a speedy cargo plane character with aviator goggles and parcels'],
        'delivery_ship' => ['delivery', 'Корабль Контейнер', $r, '🚢', 'Везёт через океан целый склад сюрпризов.', 'a sturdy container ship captain character stacked with colorful containers, ocean waves'],
        'delivery_master' => ['delivery', 'Мастер Ли', $e, '🏮', 'Мудрый логист: знает короткий путь через полмира.', 'a wise respectful logistics master with a glowing route map and a lantern, parcels floating, dramatic aura, no stereotypes'],
        // Красивые номера и тарифы — Короткий стрит.
        'numbers_sim' => ['numbers', 'Симка Сёма', $c, '📶', 'Маленькая, но со связями по всей стране.', 'a cute SIM card character with a gold chip face and signal bars'],
        'numbers_unlimited' => ['numbers', 'Безлимитыч', $c, '♾️', 'Интернет без конца и без края.', 'an energetic infinity-symbol character surfing on data streams'],
        'numbers_777' => ['numbers', 'Мистер 777', $r, '🎰', 'Номер, который запоминают с первого раза.', 'a slick SIM card gentleman with a golden 777 number on the chest'],
        'numbers_platinum' => ['numbers', 'Платиновый Тариф', $e, '🏆', 'Лимитированное предложение: всё и сразу.', 'a premium platinum tariff hero holding unlimited minutes, SMS and data icons, dramatic aura'],
        // Миллион в бутылке — Любая.
        'million_banknote' => ['million', 'Купюрка', $c, '💵', 'Свернулась трубочкой и залезла в бутылку.', 'a rolled banknote character peeking out of a glass bottle'],
        'million_capital' => ['million', 'Бутыль Капитал', $c, '🍾', 'Внутри — ровно миллион, снаружи — шик.', 'a confident glass bottle stuffed with shredded money, golden cork hat'],
        'million_vase' => ['million', 'Ваза Фортуна', $r, '🏺', 'Сувенир, который приносит удачу в дом.', 'a lucky souvenir vase filled with cut money, glowing ornaments'],
        'million_millionaire' => ['million', 'Миллионер в Бутылке', $e, '💰', 'Исполняет желания, но только крупные.', 'a genie-like millionaire emerging from a money-filled bottle, golden coins swirling, dramatic aura'],
        // Легендарные.
        'legend_promocodus' => ['legend', 'Промокодус', $l, '🎟️', 'Знает промокод на любую комбинацию.', 'a legendary hero made of a glowing golden promo code ticket, cape, golden radiance, heroic pose'],
        'legend_courier' => ['legend', 'Курьер Молния', $l, '⚡', 'Доставляет удачу быстрее молнии.', 'a legendary lightning-fast courier with a glowing parcel, lightning trail, golden radiance, heroic pose'],
    ];
}

function hero_sync_catalog(PDO $pdo): void
{
    $rarityOrder = ['common' => 1, 'rare' => 2, 'epic' => 3, 'legendary' => 4];
    $factionOrder = array_flip(array_keys(hero_factions()));
    // Добавляются только карты, которых ещё нет: существующие правятся в админке и не перезаписываются.
    $existing = array_flip($pdo->query('SELECT code FROM hero_cards')->fetchAll(PDO::FETCH_COLUMN));
    $stmt = $pdo->prepare(
        'INSERT IGNORE INTO hero_cards (code,faction,combo_key,name,rarity,icon,description,sort_order,is_active)
         VALUES (?,?,?,?,?,?,?,?,1)'
    );
    $factions = hero_factions();
    $i = 0;
    foreach (hero_card_definitions() as $code => [$faction, $name, $rarity, $icon, $description]) {
        $i++;
        if (isset($existing[$code])) continue;
        $sort = ($factionOrder[$faction] ?? 99) * 100 + ($rarityOrder[$rarity] ?? 9) * 10 + $i % 10;
        $stmt->execute([$code, $faction, $factions[$faction]['combo'], $name, $rarity, $icon, $description, $sort]);
    }
}

/** Все активные карты справочника: id => карта. */
function hero_cards_all(PDO $pdo, bool $refresh = false): array
{
    static $cache = null;
    if ($cache !== null && !$refresh) return $cache;
    $cache = [];
    foreach ($pdo->query('SELECT * FROM hero_cards WHERE is_active=1 ORDER BY sort_order,id')->fetchAll() as $row) {
        $cache[(int)$row['id']] = $row;
    }
    return $cache;
}

/**
 * Где лежит арт карт. Загруженный из админки — в storage/cards (на сервере
 * папка кода смонтирована только для чтения), арт, который пришёл вместе
 * с игрой, — в assets/cards. Загруженный важнее.
 */
function hero_art_upload_dir(): string { return dirname(__DIR__) . '/storage/cards'; }
function hero_art_bundled_dir(): string { return dirname(__DIR__) . '/assets/cards'; }

function hero_card_art_path(string $code): string
{
    if (!preg_match('/^[a-z0-9_]{2,48}$/', $code)) return '';
    foreach ([hero_art_upload_dir(), hero_art_bundled_dir()] as $dir) {
        foreach (HERO_ART_EXTENSIONS as $ext) {
            $file = $dir . '/' . $code . '.' . $ext;
            if (is_file($file)) return $file;
        }
    }
    return '';
}

function hero_card_art_url(string $code): string
{
    $file = hero_card_art_path($code);
    if ($file === '') return '';
    $version = (string)@filemtime($file);
    if (str_starts_with($file, hero_art_upload_dir() . '/')) {
        return app_url('/card_art.php?c=' . rawurlencode($code) . '&v=' . $version);
    }
    return app_url('/assets/cards/' . basename($file)) . '?v=' . $version;
}

/** Сохранить загруженный через форму арт карты. */
function hero_card_store_art(string $code, array $upload): void
{
    if ((int)($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string)($upload['tmp_name'] ?? ''))) {
        throw new RuntimeException('Файл не загружен.');
    }
    hero_card_store_art_bytes($code, (string)file_get_contents((string)$upload['tmp_name']));
}

/**
 * Сохранить арт карты из содержимого файла. Принимаются только настоящие
 * картинки WebP, PNG или JPEG до 3 МБ и не меньше 200×200; имя файла — код
 * карты, расширение — по типу картинки.
 */
function hero_card_store_art_bytes(string $code, string $bytes): void
{
    if (!preg_match('/^[a-z0-9_]{2,48}$/', $code)) throw new RuntimeException('Некорректный код карты.');
    if ($bytes === '') throw new RuntimeException('Файл пустой.');
    if (strlen($bytes) > 3 * 1024 * 1024) throw new RuntimeException('Файл больше 3 МБ.');
    $info = @getimagesizefromstring($bytes);
    $types = [IMAGETYPE_WEBP => 'webp', IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg'];
    if (!$info || !isset($types[$info[2]])) throw new RuntimeException('Нужна картинка WebP, PNG или JPEG.');
    if ($info[0] < 200 || $info[1] < 200) throw new RuntimeException('Картинка слишком маленькая: нужно хотя бы 200×200.');
    $dir = storage_dir('cards');
    $target = $dir . '/' . $code . '.' . $types[$info[2]];
    $tmp = $target . '.part';
    if (@file_put_contents($tmp, $bytes) !== strlen($bytes) || !@rename($tmp, $target)) {
        @unlink($tmp);
        throw new RuntimeException('Не удалось сохранить файл в хранилище игры.');
    }
    @chmod($target, 0644);
    // Старые версии другого формата больше не нужны
    foreach (HERO_ART_EXTENSIONS as $ext) {
        $old = $dir . '/' . $code . '.' . $ext;
        if ($old !== $target && is_file($old)) @unlink($old);
    }
}

/**
 * Удалить арт карты. Возвращает false, если остался арт, который пришёл
 * вместе с игрой и лежит в папке только для чтения.
 */
function hero_card_delete_art(string $code): bool
{
    if (!preg_match('/^[a-z0-9_]{2,48}$/', $code)) return true;
    foreach ([hero_art_upload_dir(), hero_art_bundled_dir()] as $dir) {
        foreach (HERO_ART_EXTENSIONS as $ext) {
            $file = $dir . '/' . $code . '.' . $ext;
            if (is_file($file)) @unlink($file);
        }
    }
    return hero_card_art_path($code) === '';
}

/** Маленькая карта для меню и вееров: то же, что PokerCards.mini() в браузере. */
function hero_mini_html(array $public, string $style = ''): string
{
    $art = $public['art'] ? '<img src="' . e((string)$public['art']) . '" alt="" loading="lazy">' : '<i aria-hidden="true">' . e((string)$public['icon']) . '</i>';
    return '<span class="dk-mini hc-' . e((string)$public['rarity']) . '" style="--hc-a:' . e((string)$public['colors'][0]) . ';--hc-b:' . e((string)$public['colors'][1]) . ($style !== '' ? ';' . e($style) : '') . '"><span class="dk-mini-art">' . $art . '</span></span>';
}

/** Карты для обучения: три на одну комбинацию, две на другие и легендарная. */
function hero_guide_cards(PDO $pdo): array
{
    $meta = hero_rarity_meta();
    $groups = [];
    $legend = null;
    foreach (hero_cards_all($pdo) as $card) {
        if ((string)$card['rarity'] === 'legendary') { $legend ??= $card; continue; }
        $groups[(string)$card['combo_key']][] = $card;
    }
    $main = $groups['poker'] ?? (reset($groups) ?: []);
    $rank = ['common' => 0, 'rare' => 1, 'epic' => 2];
    usort($main, static fn($a, $b) => ($rank[$b['rarity']] ?? 0) <=> ($rank[$a['rarity']] ?? 0));
    $list = array_slice($main, 0, 3);
    foreach ($groups as $combo => $cards) {
        if ($main && $combo === (string)$main[0]['combo_key']) continue;
        if (count($list) >= 5) break;
        usort($cards, static fn($a, $b) => ($rank[$b['rarity']] ?? 0) <=> ($rank[$a['rarity']] ?? 0));
        $list[] = $cards[0];
    }
    if ($legend) $list[] = $legend;
    return array_map(static function (array $card) use ($meta): array {
        $public = hero_card_public($card);
        return $public + ['base' => (int)$meta[$public['rarity']]['base'], 'deck_points' => (int)$meta[$public['rarity']]['deck']];
    }, $list);
}

/** Три карты для витрины: лучшие у игрока, а если их мало — самые яркие из каталога. */
function hero_showcase(PDO $pdo, int $userId, int $count = 3): array
{
    $cards = hero_cards_all($pdo);
    $rank = ['common' => 0, 'rare' => 1, 'epic' => 2, 'legendary' => 3];
    $sort = static function (array $list) use ($rank): array {
        usort($list, static fn($a, $b) => [$rank[$b['rarity']] ?? 0, (int)$a['id']] <=> [$rank[$a['rarity']] ?? 0, (int)$b['id']]);
        return $list;
    };
    $own = $sort(array_values(array_intersect_key($cards, hero_user_cards($pdo, $userId))));
    $list = array_slice($own, 0, $count);
    if (count($list) < $count) {
        $used = array_column($list, 'id');
        foreach ($sort(array_values($cards)) as $card) {
            if (count($list) >= $count) break;
            if (!in_array($card['id'], $used, false)) $list[] = $card;
        }
    }
    return array_map('hero_card_public', $list);
}

/** Карта в виде, который отдаётся в браузер. */
function hero_card_public(array $card): array
{
    $factions = hero_factions();
    $faction = $factions[(string)$card['faction']] ?? $factions['legend'];
    $catalog = classic_category_catalog();
    $combo = $card['combo_key'] !== null ? (string)$card['combo_key'] : '';
    return [
        'id' => (int)$card['id'],
        'code' => (string)$card['code'],
        'name' => (string)$card['name'],
        'rarity' => (string)$card['rarity'],
        'rarity_name' => hero_rarity_name((string)$card['rarity']),
        'faction' => (string)$card['faction'],
        'faction_name' => (string)$faction['name'],
        'combo' => $combo,
        'combo_name' => $combo !== '' ? (string)($catalog[$combo]['name'] ?? '') : 'Любая на выбор',
        'icon' => (string)$card['icon'],
        'description' => (string)$card['description'],
        'colors' => [(string)$faction['a'], (string)$faction['b']],
        'art' => hero_card_art_url((string)$card['code']),
    ];
}

/** Разметка карты для страниц на PHP. JS рисует такую же (PokerCards.render). */
function hero_card_html(array $card, array $options = []): string
{
    $pub = isset($card['rarity_name']) ? $card : hero_card_public($card);
    $classes = ['hc', 'hc-' . $pub['rarity']];
    if (!empty($options['missing'])) $classes[] = 'is-missing';
    if (!empty($options['locked'])) $classes[] = 'is-locked';
    if (!empty($options['class'])) $classes[] = (string)$options['class'];
    $style = '--hc-a:' . e($pub['colors'][0]) . ';--hc-b:' . e($pub['colors'][1]);
    $art = $pub['art'] !== ''
        ? '<img src="' . e($pub['art']) . '" alt="" loading="lazy">'
        : '<span class="hc-emoji" aria-hidden="true">' . e($pub['icon']) . '</span>';
    if (!empty($options['missing'])) {
        $art = '<span class="hc-emoji hc-unknown" aria-hidden="true">?</span>';
    }
    $badge = !empty($options['locked']) ? '<span class="hc-flag">На столе</span>' : (!empty($options['flag']) ? '<span class="hc-flag">' . e((string)$options['flag']) . '</span>' : '');
    $name = !empty($options['missing']) ? 'Не найдена' : $pub['name'];
    if (!empty($options['perk'])) $art .= '<span class="hc-gift" aria-label="На обороте бонус">' . game_icon('gift') . '</span>';
    $tag = !empty($options['button']) ? 'button type="button"' : 'div';
    $close = !empty($options['button']) ? 'button' : 'div';
    $data = ' data-card-id="' . (int)$pub['id'] . '"';
    return '<' . $tag . ' class="' . e(implode(' ', $classes)) . '" style="' . $style . '"' . $data . ' title="' . e($name . ' · ' . $pub['rarity_name']) . '">'
        . '<span class="hc-top"><span class="hc-rarity">' . e($pub['rarity_name']) . '</span>' . $badge . '</span>'
        . '<span class="hc-art">' . $art . '</span>'
        . '<span class="hc-name">' . e($name) . '</span>'
        . '<span class="hc-combo">' . e($pub['combo_name']) . '</span>'
        . '</' . $close . '>';
}

/** Карты игрока: card_id => строка коллекции (с полем staked_room_id). */
function hero_user_cards(PDO $pdo, int $userId, bool $forUpdate = false): array
{
    $stmt = $pdo->prepare('SELECT * FROM user_hero_cards WHERE user_id=?' . ($forUpdate ? ' FOR UPDATE' : ''));
    $stmt->execute([$userId]);
    $result = [];
    foreach ($stmt->fetchAll() as $row) $result[(int)$row['card_id']] = $row;
    return $result;
}

/**
 * Сила комбинации, если поставить одну эту карту, %.
 *
 * Сила — шанс, что карта поможет броску: см. hero_help_roll().
 * p = база поставленной карты + вклад до трёх лучших других карт той же фракции
 *     в коллекции + 3 за каждую легендарную в коллекции (кроме поставленной),
 *     но не больше потолка из настроек (по умолчанию 85%).
 * Легендарная карта усиливает выбранную игроком комбинацию: ей помогают карты
 * фракции этой комбинации.
 */
function hero_luck_breakdown(PDO $pdo, int $userId, int $cardId, ?string $comboKey = null, ?array $owned = null): array
{
    $cards = hero_cards_all($pdo);
    $card = $cards[$cardId] ?? null;
    if (!$card) throw new RuntimeException('Карта не найдена.');
    $owned ??= hero_user_cards($pdo, $userId);
    $meta = hero_rarity_meta();
    $combo = $card['combo_key'] !== null ? (string)$card['combo_key'] : (string)$comboKey;
    $faction = null;
    foreach (hero_factions() as $key => $info) if ($info['combo'] === $combo) $faction = $key;

    $base = (int)$meta[(string)$card['rarity']]['base'];
    $support = [];
    $legendBonus = 0;
    foreach ($owned as $ownedId => $_row) {
        if ($ownedId === $cardId || !isset($cards[$ownedId])) continue;
        $other = $cards[$ownedId];
        if ((string)$other['rarity'] === 'legendary') { $legendBonus += hero_setting('hero_legend_bonus'); continue; }
        if ($faction !== null && (string)$other['faction'] === $faction) {
            $support[] = ['id' => $ownedId, 'name' => (string)$other['name'], 'points' => (int)$meta[(string)$other['rarity']]['support']];
        }
    }
    usort($support, static fn($a, $b) => $b['points'] <=> $a['points']);
    $support = array_slice($support, 0, 3);
    $supportSum = array_sum(array_column($support, 'points'));
    $cap = hero_luck_cap();
    $total = min($cap, $base + $supportSum + $legendBonus);
    return [
        'luck' => $total,
        'base' => $base,
        'support' => $support,
        'support_sum' => $supportSum,
        'legend_bonus' => $legendBonus,
        'combo' => $combo,
        'capped' => ($base + $supportSum + $legendBonus) > $cap,
    ];
}

/** Фракция, чьи карты усиливают эту комбинацию. */
function hero_combo_faction(string $combo): ?string
{
    foreach (hero_factions() as $key => $info) if ($info['combo'] === $combo) return $key;
    return null;
}

/**
 * Сила боевой колоды по каждой её комбинации.
 *
 * $deck — [card_id => комбинация]. Для комбинации:
 *   база сильнейшей карты + вклад остальных карт колоды с той же комбинацией
 *   + до трёх лучших карт этой фракции, оставшихся в коллекции
 *   + бонус за каждую легендарную, которая в колоду не вошла,
 * но не больше потолка. Колода из одной карты даёт ровно ту же силу, что и
 * одиночная ставка. То же самое считает подборщик колоды (cards.js, deckChances).
 */
function hero_deck_chances(PDO $pdo, int $userId, array $deck, ?array $owned = null): array
{
    $cards = hero_cards_all($pdo);
    $owned ??= hero_user_cards($pdo, $userId);
    $meta = hero_rarity_meta();
    $cap = hero_luck_cap();
    $legendBonus = 0;
    foreach ($owned as $ownedId => $_row) {
        if (!isset($deck[$ownedId]) && (string)($cards[$ownedId]['rarity'] ?? '') === 'legendary') $legendBonus += hero_setting('hero_legend_bonus');
    }
    $byCombo = [];
    foreach ($deck as $cardId => $combo) {
        if (isset($cards[$cardId])) $byCombo[(string)$combo][] = (int)$cardId;
    }
    $result = [];
    foreach ($byCombo as $combo => $ids) {
        $gain = static fn(int $id): int => $meta[(string)$cards[$id]['rarity']]['base'] - $meta[(string)$cards[$id]['rarity']]['deck'];
        // Главной считается карта, у которой база больше всего превышает вклад «второй»:
        // так сумма получается наибольшей при любых настройках.
        usort($ids, static fn($a, $b) => [$gain($b), $a] <=> [$gain($a), $b]);
        $base = (int)$meta[(string)$cards[$ids[0]]['rarity']]['base'];
        $deckSum = 0;
        foreach (array_slice($ids, 1) as $id) $deckSum += (int)$meta[(string)$cards[$id]['rarity']]['deck'];
        $faction = hero_combo_faction((string)$combo);
        $support = [];
        foreach ($owned as $ownedId => $_row) {
            if (isset($deck[$ownedId]) || !isset($cards[$ownedId]) || $faction === null || (string)$cards[$ownedId]['faction'] !== $faction) continue;
            $support[] = (int)$meta[(string)$cards[$ownedId]['rarity']]['support'];
        }
        rsort($support);
        $support = array_slice($support, 0, 3);
        $sum = $base + $deckSum + array_sum($support) + $legendBonus;
        $result[(string)$combo] = [
            'luck' => min($cap, $sum), 'base' => $base, 'deck_sum' => $deckSum, 'cards' => count($ids),
            'support_sum' => array_sum($support), 'support_count' => count($support), 'legend_bonus' => $legendBonus, 'capped' => $sum > $cap,
        ];
    }
    return $result;
}

/** Колода из запроса: новый вид {deck: [{id, combo}]} или прежний {card_id, card_combo}. */
function hero_deck_input(array $data): array
{
    $raw = $data['deck'] ?? null;
    if (is_string($raw)) $raw = json_decode($raw, true);
    $deck = [];
    if (is_array($raw)) {
        foreach (array_slice(array_values($raw), 0, 20) as $item) {
            if (!is_array($item)) continue;
            $id = (int)($item['id'] ?? 0);
            if ($id > 0) $deck[] = ['id' => $id, 'combo' => isset($item['combo']) && is_string($item['combo']) ? $item['combo'] : null];
        }
    } elseif ((int)($data['card_id'] ?? 0) > 0) {
        $deck[] = ['id' => (int)$data['card_id'], 'combo' => isset($data['card_combo']) ? (string)$data['card_combo'] : null];
    }
    return $deck;
}

/**
 * Пробные карты для тренировки с ИИ: если у игрока меньше карт, чем помещается в
 * колоду, недостающие берутся на время боя из обычных карт каталога, по одной на
 * комбинацию, поровну для школы и второй части. В коллекцию они не попадают.
 */
function hero_trial_cards(PDO $pdo, array $owned): array
{
    $need = hero_deck_max() - count(array_intersect_key($owned, hero_cards_all($pdo)));
    if ($need <= 0) return [];
    $catalog = classic_category_catalog();
    $byStage = ['school' => [], 'poker' => []];
    $seen = [];
    foreach (hero_cards_all($pdo) as $id => $card) {
        $combo = (string)$card['combo_key'];
        if ((string)$card['rarity'] !== 'common' || isset($owned[$id]) || isset($seen[$combo]) || !isset($catalog[$combo])) continue;
        $seen[$combo] = true;
        $byStage[(string)$catalog[$combo]['stage'] === 'school' ? 'school' : 'poker'][] = $id;
    }
    $ids = [];
    while (count($ids) < $need && ($byStage['school'] || $byStage['poker'])) {
        foreach (['poker', 'school'] as $stage) if (count($ids) < $need && $byStage[$stage]) $ids[] = array_shift($byStage[$stage]);
    }
    return $ids;
}

/** Всё, что нужно подборщику колоды: карты, правила и вклад коллекции. */
function hero_deck_builder(PDO $pdo, int $userId, bool $training = false): array
{
    $options = hero_stake_options($pdo, $userId, $training);
    $cards = hero_cards_all($pdo);
    $meta = hero_rarity_meta();
    foreach ($options as &$option) {
        $option['base'] = (int)$meta[$option['rarity']]['base'];
        $option['deck_points'] = (int)$meta[$option['rarity']]['deck'];
    }
    unset($option);
    $support = [];
    $legends = [];
    foreach (hero_user_cards($pdo, $userId) as $cardId => $_row) {
        if (!isset($cards[$cardId])) continue;
        $card = $cards[$cardId];
        if ((string)$card['rarity'] === 'legendary') { $legends[] = $cardId; continue; }
        $support[(string)$card['combo_key']][] = ['id' => $cardId, 'points' => (int)$meta[(string)$card['rarity']]['support']];
    }
    return [
        'options' => $options,
        'support' => (object)$support,
        'legends' => $legends,
        'rules' => ['cap' => hero_luck_cap(), 'legend_bonus' => hero_setting('hero_legend_bonus'), 'max' => hero_deck_max(), 'loss' => $training ? 0 : hero_loss_cards(), 'uses' => hero_luck_uses()],
        'training' => $training,
    ];
}

/**
 * Карты, которые можно поставить, с удачей по каждой. Лучшая помечена. Для
 * тренировки к своим добавляются пробные.
 */
function hero_stake_options(PDO $pdo, int $userId, bool $training = false): array
{
    $owned = hero_user_cards($pdo, $userId);
    $cards = hero_cards_all($pdo);
    $catalog = classic_category_catalog();
    $options = [];
    $pool = $owned;
    if ($training) foreach (hero_trial_cards($pdo, $owned) as $id) $pool[$id] = ['staked_room_id' => null, 'trial' => true];
    foreach ($pool as $cardId => $row) {
        if (!isset($cards[$cardId]) || ($row['staked_room_id'] !== null && !$training)) continue;
        $card = $cards[$cardId];
        $pub = hero_card_public($card);
        if (!empty($row['trial'])) $pub['trial'] = true;
        if ((string)$card['rarity'] === 'legendary') {
            // Легендарная: удача считается для каждой комбинации, по умолчанию — лучшая.
            $best = null; $byCombo = [];
            foreach (array_keys($catalog) as $comboKey) {
                $b = hero_luck_breakdown($pdo, $userId, $cardId, $comboKey, $owned);
                $byCombo[$comboKey] = $b['luck'];
                if ($best === null || $b['luck'] > $best['luck']) $best = $b;
            }
            $pub['luck'] = $best['luck'];
            $pub['luck_detail'] = $best;
            $pub['luck_by_combo'] = $byCombo;
            $pub['best_combo'] = $best['combo'];
        } else {
            $b = hero_luck_breakdown($pdo, $userId, $cardId, null, $owned);
            $pub['luck'] = $b['luck'];
            $pub['luck_detail'] = $b;
        }
        $options[] = $pub;
    }
    usort($options, static fn($a, $b) => [$b['luck'], $b['id']] <=> [$a['luck'], $a['id']]);
    if ($options) $options[0]['strongest'] = true;
    return $options;
}

/* ───────────────────────── Паки ───────────────────────── */

/**
 * Выдать недельный пак, если пора, и вернуть первый неоткрытый пак (любой).
 * Недельных неоткрытых — не больше одного: пока старый не открыт, новый не приходит.
 * Следующий — через 7 дней после выдачи предыдущего. Бонусные паки (приз турнира,
 * подарок админа) лежат отдельно и недельную очередь не задерживают.
 */
function hero_pack_ensure(PDO $pdo, int $userId): ?array
{
    if (hero_cards_enabled()) hero_weekly_pack_issue($pdo, $userId);
    // Сначала те, что скоро сгорят
    $stmt = $pdo->prepare('SELECT * FROM hero_packs WHERE user_id=? AND opened_at IS NULL AND (expires_at IS NULL OR expires_at > NOW()) ORDER BY expires_at IS NULL, expires_at, id LIMIT 1');
    $stmt->execute([$userId]);
    return $stmt->fetch() ?: null;
}

function hero_weekly_pack_due(?array $lastWeekly): bool
{
    return !$lastWeekly || ($lastWeekly['opened_at'] !== null && strtotime((string)$lastWeekly['issued_at']) <= time() - hero_pack_interval_days() * 86400);
}

function hero_weekly_pack_issue(PDO $pdo, int $userId): void
{
    $stmt = $pdo->prepare("SELECT * FROM hero_packs WHERE user_id=? AND source='weekly' ORDER BY id DESC LIMIT 1");
    $stmt->execute([$userId]);
    if (!hero_weekly_pack_due($stmt->fetch() ?: null)) return;

    $own = !$pdo->inTransaction();
    if ($own) $pdo->beginTransaction();
    try {
        $pdo->prepare('SELECT id FROM users WHERE id=? FOR UPDATE')->execute([$userId]);
        $stmt = $pdo->prepare("SELECT * FROM hero_packs WHERE user_id=? AND source='weekly' ORDER BY id DESC LIMIT 1 FOR UPDATE");
        $stmt->execute([$userId]);
        if (hero_weekly_pack_due($stmt->fetch() ?: null)) {
            $pdo->prepare("INSERT INTO hero_packs (user_id,issued_at,source) VALUES (?,NOW(),'weekly')")->execute([$userId]);
            $id = (int)$pdo->lastInsertId();
            create_notification($pdo, $userId, 'hero_pack', 'Новый пак карточек', hero_pack_size() . ' ' . hero_cards_word(hero_pack_size()) . ' героев ждут в коллекции. Откройте пак!', '/collection.php', 'hero_pack:' . $id);
        }
        if ($own) $pdo->commit();
    } catch (Throwable $e) {
        if ($own && $pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

/** Сколько паков ждут открытия (недельный + бонусные). */
function hero_unopened_packs(PDO $pdo, int $userId): int
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM hero_packs WHERE user_id=? AND opened_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())');
    $stmt->execute([$userId]);
    return (int)$stmt->fetchColumn();
}

/** Неоткрытые паки со сроком: [{n, until, source}] по датам сгорания — для инвентаря и бонусов. */
function hero_expiring_packs(PDO $pdo, int $userId): array
{
    $stmt = $pdo->prepare("SELECT source,source_ref,expires_at,COUNT(*) n FROM hero_packs WHERE user_id=? AND opened_at IS NULL AND expires_at > NOW()
        GROUP BY source,source_ref,expires_at ORDER BY expires_at LIMIT 50");
    $stmt->execute([$userId]);
    return $stmt->fetchAll();
}

/** Когда придёт следующий недельный пак (null — недельный ещё не открыт). */
function hero_next_pack_at(PDO $pdo, int $userId): ?int
{
    $stmt = $pdo->prepare("SELECT issued_at,opened_at FROM hero_packs WHERE user_id=? AND source='weekly' ORDER BY id DESC LIMIT 1");
    $stmt->execute([$userId]);
    $last = $stmt->fetch();
    if (!$last) return time();
    if ($last['opened_at'] === null) return null;
    return strtotime((string)$last['issued_at']) + hero_pack_interval_days() * 86400;
}

/**
 * Бонусные паки: приз турнира или подарок админа. Вызывать внутри транзакции.
 * Неоткрытых бонусных паков у игрока не больше 50 — защита от ошибок в настройках.
 */
function hero_grant_bonus_packs(PDO $pdo, int $userId, int $count, string $source, string $ref, string $title, string $text, ?string $expiresAt = null): int
{
    $count = max(0, min(20, $count));
    if ($count === 0) return 0;
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM hero_packs WHERE user_id=? AND opened_at IS NULL AND source<>'weekly'");
    $stmt->execute([$userId]);
    $room = max(0, 50 - (int)$stmt->fetchColumn());
    $count = min($count, $room);
    $insert = $pdo->prepare('INSERT INTO hero_packs (user_id,issued_at,source,source_ref,expires_at) VALUES (?,NOW(),?,?,?)');
    $lastId = 0;
    for ($i = 0; $i < $count; $i++) {
        $insert->execute([$userId, $source, mb_substr($ref, 0, 64), $expiresAt]);
        $lastId = (int)$pdo->lastInsertId();
    }
    if ($count > 0) create_notification($pdo, $userId, 'hero_pack', $title, $text, '/collection.php', 'hero_bonus:' . $lastId);
    // Призовые паки турнира приходят в коробке вместе с остальным призом
    if ($count > 0 && $source !== 'prize') reward_add($pdo, $userId, 'packs', $title, $text, [['type' => 'packs', 'amount' => $count]], '/collection.php', $count === 1 ? 'Открыть пак' : 'Открыть паки', 'packs:' . $lastId);
    return $count;
}

function hero_packs_word(int $n): string
{
    $n = abs($n) % 100;
    $n1 = $n % 10;
    if ($n > 10 && $n < 20) return 'паков';
    if ($n1 === 1) return 'пак';
    if ($n1 >= 2 && $n1 <= 4) return 'пака';
    return 'паков';
}

function hero_pick_rarity(array $allowed): string
{
    $meta = hero_rarity_meta();
    $total = 0;
    foreach ($allowed as $rarity) $total += $meta[$rarity]['weight'];
    if ($total <= 0) return $allowed[0];
    $roll = random_int(1, $total);
    foreach ($allowed as $rarity) {
        $roll -= $meta[$rarity]['weight'];
        if ($roll <= 0) return $rarity;
    }
    return $allowed[0];
}

/**
 * Состав пака: 5 слотов по шансам 60/28/10/2. Гарантии:
 *  — не реже чем раз в 3 пака есть карта редкая или выше;
 *  — пока коллекция не полная, в паке есть хотя бы одна новая карта.
 */
function hero_roll_pack(array $cards, array $ownedIds, int $packsWithoutRare): array
{
    $byRarity = [];
    foreach ($cards as $id => $card) $byRarity[(string)$card['rarity']][] = (int)$id;
    // Редкость, которой нет в справочнике (например, все легендарные выключены), не выпадает.
    $all = array_values(array_filter(['common', 'rare', 'epic', 'legendary'], static fn($r) => !empty($byRarity[$r])));
    if (!$all) return [];
    $size = hero_pack_size();
    $pity = hero_setting('hero_pack_pity');
    $better = array_values(array_intersect(['rare', 'epic', 'legendary'], $all));
    $slots = [];
    for ($i = 0; $i < $size; $i++) $slots[] = hero_pick_rarity($all);
    if ($pity > 0 && $better && $packsWithoutRare >= $pity - 1 && !array_intersect($slots, $better)) {
        $slots[random_int(0, $size - 1)] = hero_pick_rarity($better);
    }
    $picked = [];
    foreach ($slots as $rarity) {
        $pool = $byRarity[$rarity] ?? $byRarity['common'];
        $picked[] = $pool[random_int(0, count($pool) - 1)];
    }

    $owned = array_flip($ownedIds);
    $hasNew = false;
    foreach ($picked as $id) if (!isset($owned[$id])) { $hasNew = true; break; }
    $missing = array_values(array_diff(array_keys($cards), $ownedIds));
    if (!$hasNew && $missing) {
        // Новая карта выбирается по тем же шансам редкости среди недостающих.
        $missingByRarity = [];
        foreach ($missing as $id) $missingByRarity[(string)$cards[$id]['rarity']][] = $id;
        $rarity = hero_pick_rarity(array_keys($missingByRarity));
        $pool = $missingByRarity[$rarity];
        $slot = random_int(0, count($picked) - 1);
        $picked[$slot] = $pool[random_int(0, count($pool) - 1)];
    }
    return $picked;
}

function hero_pack_open(PDO $pdo, int $userId): array
{
    $pdo->beginTransaction();
    try {
        $pdo->prepare('SELECT id FROM users WHERE id=? FOR UPDATE')->execute([$userId]);
        $stmt = $pdo->prepare('SELECT * FROM hero_packs WHERE user_id=? AND opened_at IS NULL AND (expires_at IS NULL OR expires_at > NOW()) ORDER BY expires_at IS NULL, expires_at, id LIMIT 1 FOR UPDATE');
        $stmt->execute([$userId]);
        $pack = $stmt->fetch();
        if (!$pack) throw new RuntimeException('Неоткрытых паков нет.');

        $cards = hero_cards_all($pdo);
        $owned = hero_user_cards($pdo, $userId, true);
        $stmt = $pdo->prepare('SELECT has_rare FROM hero_packs WHERE user_id=? AND opened_at IS NOT NULL ORDER BY id DESC LIMIT ' . max(1, hero_setting('hero_pack_pity')));
        $stmt->execute([$userId]);
        $recent = array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
        $withoutRare = 0;
        foreach ($recent as $flag) { if ($flag) break; $withoutRare++; }

        $picked = hero_roll_pack($cards, array_keys($owned), $withoutRare);
        $insert = $pdo->prepare("INSERT INTO user_hero_cards (user_id,card_id,source) VALUES (?,?,'pack')");
        $result = [];
        $hasRare = 0;
        $ownedNow = $owned;
        foreach ($picked as $cardId) {
            $card = $cards[$cardId];
            if ((string)$card['rarity'] !== 'common') $hasRare = 1;
            $isNew = !isset($ownedNow[$cardId]);
            if ($isNew) {
                $insert->execute([$userId, $cardId]);
                $ownedNow[$cardId] = true;
                hero_log($pdo, $userId, $cardId, 'pack', null, (int)$pack['id']);
            } else {
                hero_log($pdo, $userId, $cardId, 'pack_duplicate', null, (int)$pack['id']);
            }
            $pub = hero_card_public($card);
            $pub['is_new'] = $isNew;
            $result[] = $pub;
        }
        $pdo->prepare('UPDATE hero_packs SET opened_at=NOW(),has_rare=?,cards_json=? WHERE id=?')
            ->execute([$hasRare, json_encode(array_values($picked)), (int)$pack['id']]);
        foreach (hero_perks_for_user($pdo, $userId, $picked) as $cardId => $perk) {
            foreach ($result as &$pub) if ($pub['id'] === $cardId) $pub['perk'] = $perk;
            unset($pub);
        }
        $collector = hero_collector_check($pdo, $userId);
        $pdo->commit();
        return ['cards' => $result, 'collector' => $collector];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

function hero_log(PDO $pdo, int $userId, int $cardId, string $action, ?int $roomId = null, ?int $packId = null, ?int $otherUserId = null): void
{
    $pdo->prepare('INSERT INTO hero_card_log (user_id,card_id,action,room_id,pack_id,other_user_id) VALUES (?,?,?,?,?,?)')
        ->execute([$userId, $cardId, $action, $roomId, $packId, $otherUserId]);
}

/* ─────────────────── Полная коллекция ─────────────────── */

/**
 * Собрал все карты — титул «Коллекционер РефСейл», золотая рамка вокруг аватара
 * и особый эффект ника. Награда остаётся, даже если потом карту проиграть.
 */
function hero_collector_check(PDO $pdo, int $userId): bool
{
    $stmt = $pdo->prepare('SELECT hero_collector_at FROM users WHERE id=?');
    $stmt->execute([$userId]);
    if ($stmt->fetchColumn()) return false;
    $total = count(hero_cards_all($pdo));
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM user_hero_cards uhc JOIN hero_cards hc ON hc.id=uhc.card_id AND hc.is_active=1 WHERE uhc.user_id=?');
    $stmt->execute([$userId]);
    if ((int)$stmt->fetchColumn() < $total || $total === 0) return false;

    $pdo->prepare('UPDATE users SET hero_collector_at=NOW() WHERE id=? AND hero_collector_at IS NULL')->execute([$userId]);
    $styleId = hero_collector_style_id($pdo);
    if ($styleId > 0) {
        $pdo->prepare('INSERT IGNORE INTO user_nickname_colors (user_id,color_id) VALUES (?,?)')->execute([$userId, $styleId]);
        $pdo->prepare("UPDATE users u JOIN nickname_colors nc ON nc.id=? SET u.nickname_color=nc.hex_color,u.nickname_color_secondary=nc.secondary_color,u.nickname_color_tertiary=nc.tertiary_color,u.nickname_effect=nc.effect,u.nickname_style_id=nc.id WHERE u.id=?")
            ->execute([$styleId, $userId]);
    }
    create_notification($pdo, $userId, 'hero_collector', 'Коллекция собрана!', 'Титул «Коллекционер РефСейл», золотая рамка и эффект ника «Коллекционер» уже ваши.', '/collection.php', 'hero_collector:' . $userId);
    return true;
}

function hero_collector_style_id(PDO $pdo): int
{
    $stmt = $pdo->prepare("SELECT id FROM nickname_colors WHERE effect='collector' ORDER BY id LIMIT 1");
    $stmt->execute();
    return (int)$stmt->fetchColumn();
}

function hero_collector_title(array $user): string
{
    return !empty($user['hero_collector_at']) ? 'Коллекционер РефСейл' : '';
}

/* ───────────────────────── Ставки ───────────────────────── */

/** Стол, на котором можно играть на карты: двое, 12 раундов. */
function hero_room_allows_cards(array $room): bool
{
    return (int)($room['card_stakes'] ?? 0) === 1;
}

/** Тренировка на картах против ИИ: удача работает как в бою, но карты ни к кому не переходят. */
function hero_room_is_training(array $room): bool
{
    return (int)($room['card_training'] ?? 0) === 1;
}

/**
 * Поставить боевую колоду (1–5 карт) на стол. Вызывающий держит транзакцию и
 * блокировку стола. Возвращает силу по комбинациям колоды.
 */
function hero_deck_place(PDO $pdo, array $room, int $userId, array $deckInput): array
{
    if (!hero_room_allows_cards($room)) throw new RuntimeException('Этот стол без игры на карты.');
    if (!hero_cards_enabled()) throw new RuntimeException('Игра на карты героев сейчас выключена.');
    if (!$deckInput) throw new RuntimeException('Соберите колоду: нужна хотя бы одна карта.');
    $max = hero_deck_max();
    if (count($deckInput) > $max) throw new RuntimeException('В колоду можно взять не больше ' . $max . ' ' . ($max === 1 ? 'карты' : 'карт') . '.');
    $training = hero_room_is_training($room);
    $owned = hero_user_cards($pdo, $userId, true);
    $trial = $training ? array_flip(hero_trial_cards($pdo, $owned)) : [];
    $cards = hero_cards_all($pdo);
    $catalog = classic_category_catalog();
    $deck = [];
    foreach ($deckInput as $item) {
        $cardId = (int)$item['id'];
        if (isset($deck[$cardId])) throw new RuntimeException('Одна и та же карта не может стоять в колоде дважды.');
        if (!isset($owned[$cardId]) && !isset($trial[$cardId])) throw new RuntimeException('Этой карты нет в вашей коллекции.');
        if (!$training && $owned[$cardId]['staked_room_id'] !== null) throw new RuntimeException('Одна из карт уже стоит на другом столе.');
        $card = $cards[$cardId] ?? null;
        if (!$card) throw new RuntimeException('Одна из карт сейчас недоступна.');
        $combo = (string)$card['combo_key'];
        if ((string)$card['rarity'] === 'legendary') {
            $combo = (string)($item['combo'] ?? '');
            if (!isset($catalog[$combo])) throw new RuntimeException('Выберите комбинацию, которую усилит легендарная карта.');
        }
        $deck[$cardId] = $combo;
    }
    $existing = $pdo->prepare("SELECT id FROM hero_card_stakes WHERE room_id=? AND user_id=? AND status='active' LIMIT 1");
    $existing->execute([(int)$room['id'], $userId]);
    if ($existing->fetchColumn()) throw new RuntimeException('Вы уже поставили карты на этот стол.');

    $chances = hero_deck_chances($pdo, $userId, $deck, $owned);
    $insert = $pdo->prepare("INSERT INTO hero_card_stakes (room_id,user_id,card_id,combo_key,luck_pct,status) VALUES (?,?,?,?,?,'active')");
    $lock = $pdo->prepare('UPDATE user_hero_cards SET staked_room_id=? WHERE user_id=? AND card_id=?');
    foreach ($deck as $cardId => $combo) {
        $insert->execute([(int)$room['id'], $userId, $cardId, $combo, (int)$chances[$combo]['luck']]);
        if ($training) continue; // в тренировке карта остаётся в коллекции и ничем не рискует
        $lock->execute([(int)$room['id'], $userId, $cardId]);
        hero_log($pdo, $userId, $cardId, 'stake', (int)$room['id']);
    }
    return $chances;
}

/**
 * Колода ИИ для тренировки — зеркало колоды игрока: столько же карт, те же редкости
 * и та же сила, но на другие комбинации. Так бой честный при любой колоде.
 */
function hero_training_bot_deck(PDO $pdo, array $room, int $botId, int $playerId): void
{
    $cards = hero_cards_all($pdo);
    $catalog = classic_category_catalog();
    $groups = [];
    $used = [];
    foreach (hero_active_stakes($pdo, (int)$room['id'], $playerId) as $stake) {
        $groups[(string)$stake['combo_key']][] = $stake;
        $used[(int)$stake['card_id']] = true;
    }
    $free = ['school' => [], 'poker' => []];
    foreach ($catalog as $combo => $meta) $free[(string)$meta['stage'] === 'school' ? 'school' : 'poker'][] = (string)$combo;
    shuffle($free['school']);
    shuffle($free['poker']);
    $rank = ['common' => 0, 'rare' => 1, 'epic' => 2, 'legendary' => 3];
    $insert = $pdo->prepare("INSERT INTO hero_card_stakes (room_id,user_id,card_id,combo_key,luck_pct,status) VALUES (?,?,?,?,?,'active')");
    foreach ($groups as $combo => $stakes) {
        $stage = (string)($catalog[$combo]['stage'] ?? '') === 'school' ? 'school' : 'poker';
        // Своя комбинация того же этапа и той же цены (1–3 или 4–6): иначе при равной силе
        // ИИ с шестёрками обыгрывал бы игрока с единицами. Повтор — только если других не осталось
        $dear = static fn(string $key): bool => in_array($key, ['fours', 'fives', 'sixes'], true);
        usort($free[$stage], static fn($a, $b) => [$a === (string)$combo, $dear($a) !== $dear((string)$combo)] <=> [$b === (string)$combo, $dear($b) !== $dear((string)$combo)]);
        $target = array_shift($free[$stage]) ?? (string)$combo;
        foreach ($stakes as $stake) {
            $want = (string)($cards[(int)$stake['card_id']]['rarity'] ?? 'common');
            $pick = null;
            foreach ($cards as $id => $card) {
                if (isset($used[$id])) continue;
                $legend = (string)$card['rarity'] === 'legendary';
                if (!$legend && (string)$card['combo_key'] !== $target) continue;
                if ($legend && $want !== 'legendary') continue;
                $distance = abs($rank[(string)$card['rarity']] - $rank[$want]);
                if ($pick === null || $distance < $pick[1]) $pick = [$id, $distance];
            }
            if ($pick === null) continue; // в этой фракции кончились карты: у ИИ будет на карту меньше
            $used[$pick[0]] = true;
            $insert->execute([(int)$room['id'], $botId, $pick[0], $target, (int)$stake['luck_pct']]);
        }
    }
}

/**
 * Когда ИИ тратит удачу: на перебросе, если собирает комбинацию своей колоды, а под
 * конец этапа — в любом случае, чтобы заряд не пропал. null — бросает как обычно.
 */
function hero_bot_luck(PDO $pdo, array $room, int $botId, array $dice, array $held, array $first, int $rollsUsed, string $wanted): ?array
{
    if (!hero_room_is_training($room) || $rollsUsed < 2 || !in_array(false, $held, true)) return null;
    $stakes = hero_active_stakes($pdo, (int)$room['id'], $botId);
    if (!$stakes) return null;
    $stage = classic_stage_for_round($room, (int)$room['current_round']);
    if (!in_array($stage, ['school', 'poker'], true)) return null;
    $column = $stage === 'school' ? 'luck_school_used' : 'luck_main_used';
    if (max(array_map(static fn($s) => (int)$s[$column], $stakes)) >= hero_luck_uses()) return null;
    $available = classic_available_categories($pdo, $room, $botId);
    $targets = hero_luck_targets($stakes, $available);
    $lastChance = count($available) <= 1 || isset($targets['']);
    if (!isset($targets[$wanted]) && !$lastChance) return null;
    return hero_luck_roll($pdo, $room, $botId, $dice, $held, $first, $rollsUsed, $wanted);
}

/** Снять ставку игрока, ушедшего из ожидающего стола: карта возвращается в коллекцию. */
function hero_stake_release(PDO $pdo, int $roomId, ?int $userId = null): void
{
    $sql = "SELECT * FROM hero_card_stakes WHERE room_id=? AND status='active'" . ($userId !== null ? ' AND user_id=?' : '') . ' FOR UPDATE';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($userId !== null ? [$roomId, $userId] : [$roomId]);
    foreach ($stmt->fetchAll() as $stake) {
        $pdo->prepare('UPDATE user_hero_cards SET staked_room_id=NULL WHERE user_id=? AND card_id=? AND staked_room_id=?')
            ->execute([(int)$stake['user_id'], (int)$stake['card_id'], $roomId]);
        $pdo->prepare('DELETE FROM hero_card_stakes WHERE id=?')->execute([(int)$stake['id']]);
        hero_log($pdo, (int)$stake['user_id'], (int)$stake['card_id'], 'unstake', $roomId);
    }
}

/**
 * Перегон карт: стол бросили в первых раундах, и сегодня эта пара уже передала
 * карту таким же ранним выходом. Сами партии одних и тех же игроков не ограничены.
 */
function hero_stake_funnel(PDO $pdo, array $room, array $playerIds): bool
{
    if ((string)$room['finish_reason'] !== 'abandonment' || (int)$room['current_round'] >= 3 || count($playerIds) !== 2) return false;
    $stmt = $pdo->prepare(
        "SELECT 1 FROM hero_card_stakes s JOIN game_rooms gr ON gr.id=s.room_id
         WHERE s.status='lost' AND s.room_id<>? AND s.settled_at>=CURRENT_DATE() AND gr.finish_reason='abandonment' AND gr.current_round<3
           AND ((s.user_id=? AND s.transferred_to=?) OR (s.user_id=? AND s.transferred_to=?)) LIMIT 1"
    );
    $stmt->execute([(int)$room['id'], $playerIds[0], $playerIds[1], $playerIds[1], $playerIds[0]]);
    return (bool)$stmt->fetchColumn();
}

/**
 * Какие карты колоды отдаёт проигравший: случайные, но сначала те, которых у
 * победителя ещё нет, — чтобы выигрыш не сгорал повтором, пока есть что забрать.
 */
function hero_loss_pick(array $stakes, array $winnerOwned, int $limit): array
{
    $new = $dup = [];
    foreach ($stakes as $stake) {
        if (isset($winnerOwned[(int)$stake['card_id']])) $dup[] = $stake; else $new[] = $stake;
    }
    $mix = static function (array $list): array {
        for ($i = count($list) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$list[$i], $list[$j]] = [$list[$j], $list[$i]];
        }
        return $list;
    };
    return array_column(array_slice(array_merge($mix($new), $mix($dup)), 0, max(0, $limit)), 'id');
}

/**
 * Итог по картам после партии. Идемпотентно: трогает только активные ставки.
 *  — один победитель: проигравший отдаёт ему hero_loss_cards() карт колоды (дубль
 *    сгорает), остальные карты проигравшего и вся колода победителя остаются у них;
 *  — ничья или отмена: все карты возвращаются.
 */
function hero_cards_settle_room(PDO $pdo, int $roomId): void
{
    $stmt = $pdo->prepare('SELECT id,status,winner_id,current_round,finish_reason,card_training FROM game_rooms WHERE id=?');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    if ($room && in_array((string)$room['status'], ['waiting', 'playing'], true)) return;
    if ($room && hero_room_is_training($room)) {
        // Тренировка с ИИ: карты никуда не уходили, просто закрываем колоды
        $pdo->prepare("UPDATE hero_card_stakes SET status='returned',settled_at=NOW() WHERE room_id=? AND status='active'")->execute([$roomId]);
        return;
    }

    $stmt = $pdo->prepare("SELECT * FROM hero_card_stakes WHERE room_id=? AND status='active' ORDER BY user_id,id FOR UPDATE");
    $stmt->execute([$roomId]);
    $stakes = $stmt->fetchAll();
    if (!$stakes) return;

    $ids = array_values(array_unique(array_map(static fn($s) => (int)$s['user_id'], $stakes)));
    $winnerId = $room && (string)$room['status'] === 'finished' && !empty($room['winner_id']) ? (int)$room['winner_id'] : 0;
    if ($winnerId > 0 && !in_array($winnerId, $ids, true)) $ids[] = $winnerId;
    sort($ids);
    foreach ($ids as $id) $pdo->prepare('SELECT id FROM users WHERE id=? FOR UPDATE')->execute([$id]);

    if ($winnerId > 0 && hero_stake_funnel($pdo, $room, $ids)) $winnerId = 0;

    $cards = hero_cards_all($pdo);
    $unlock = $pdo->prepare('UPDATE user_hero_cards SET staked_room_id=NULL WHERE user_id=? AND card_id=? AND staked_room_id=' . $roomId);
    $settle = $pdo->prepare('UPDATE hero_card_stakes SET status=?,transferred_to=?,burned=?,settled_at=NOW() WHERE id=?');
    $byOwner = [];
    foreach ($stakes as $stake) $byOwner[(int)$stake['user_id']][] = $stake;

    foreach ($byOwner as $ownerId => $deck) {
        $give = [];
        $winnerOwned = [];
        if ($winnerId > 0 && $ownerId !== $winnerId) {
            $winnerOwned = hero_user_cards($pdo, $winnerId, true);
            $give = array_flip(hero_loss_pick($deck, $winnerOwned, hero_loss_cards()));
        }
        $gained = $repeats = $lostNames = [];
        foreach ($deck as $stake) {
            $cardId = (int)$stake['card_id'];
            $name = (string)($cards[$cardId]['name'] ?? 'Карта');
            if (!isset($give[$stake['id']])) {
                // Победитель, ничья, отмена или карта колоды, которая не ушла: остаётся у владельца
                $unlock->execute([$ownerId, $cardId]);
                $settle->execute([$ownerId === $winnerId ? 'won' : 'returned', null, 0, (int)$stake['id']]);
                if ($ownerId !== $winnerId) hero_log($pdo, $ownerId, $cardId, 'returned', $roomId);
                continue;
            }
            $pdo->prepare('DELETE FROM user_hero_cards WHERE user_id=? AND card_id=?')->execute([$ownerId, $cardId]);
            hero_log($pdo, $ownerId, $cardId, 'lost', $roomId, null, $winnerId);
            $lostNames[] = $name;
            $burned = isset($winnerOwned[$cardId]);
            if (!$burned) {
                $pdo->prepare("INSERT INTO user_hero_cards (user_id,card_id,source) VALUES (?,?,'won')")->execute([$winnerId, $cardId]);
                $winnerOwned[$cardId] = true;
                hero_log($pdo, $winnerId, $cardId, 'won', $roomId, null, $ownerId);
                $gained[$cardId] = $name;
            } else {
                hero_log($pdo, $winnerId, $cardId, 'won_duplicate', $roomId, null, $ownerId);
                $repeats[] = $name;
            }
            $settle->execute(['lost', $winnerId, $burned ? 1 : 0, (int)$stake['id']]);
        }
        if (!$give) continue;

        // Одно уведомление на сторону, сколько бы карт ни перешло
        $list = static fn(array $names): string => '«' . implode('», «', $names) . '»';
        if ($gained) {
            $perks = array_map(static fn($p) => $p['title'], hero_perks_for_user($pdo, $winnerId, array_keys($gained)));
            create_notification($pdo, $winnerId, 'hero_card_won', count($gained) === 1 ? 'Карта ваша: ' . reset($gained) : 'Вы забрали ' . count($gained) . ' ' . hero_cards_word(count($gained)),
                'Из колоды соперника в вашу коллекцию: ' . $list($gained) . '.' . ($repeats ? ' Повтор ' . $list($repeats) . ' не добавляется.' : '') . ($perks ? ' На обороте бонус: ' . implode(', ', $perks) . '.' : ''),
                '/collection.php', 'hero_won:room:' . $roomId);
        } elseif ($repeats) {
            create_notification($pdo, $winnerId, 'hero_card_won', 'Эти карты у вас уже есть', 'Вы выиграли ' . $list($repeats) . ', но повторы в коллекцию не добавляются.', '/collection.php', 'hero_won:room:' . $roomId);
        }
        create_notification($pdo, $ownerId, 'hero_card_lost', count($lostNames) === 1 ? 'Карта проиграна: ' . $lostNames[0] : 'Проиграно ' . count($lostNames) . ' ' . hero_cards_word(count($lostNames)),
            'Сопернику ушли: ' . $list($lostNames) . '. Остальные карты колоды вернулись к вам.', '/collection.php', 'hero_lost:room:' . $roomId);
    }
    if ($winnerId > 0) hero_collector_check($pdo, $winnerId);
}

/**
 * Страховка на случай, если стол закрыли в обход обычных функций (админка,
 * бан, уборка ботов): незакрытые ставки на завершённых столах рассчитываются,
 * а карты, оставшиеся на ожидающем столе без игрока, возвращаются.
 */
function hero_cards_reconcile_user(PDO $pdo, int $userId): void
{
    $stmt = $pdo->prepare(
        "SELECT s.room_id, gr.status, gp.id seat
         FROM hero_card_stakes s
         LEFT JOIN game_rooms gr ON gr.id=s.room_id
         LEFT JOIN game_players gp ON gp.room_id=s.room_id AND gp.user_id=s.user_id AND gp.left_at IS NULL
         WHERE s.user_id=? AND s.status='active'"
    );
    $stmt->execute([$userId]);
    $rows = $stmt->fetchAll();
    $orphans = $pdo->prepare('SELECT uhc.card_id FROM user_hero_cards uhc LEFT JOIN hero_card_stakes s ON s.room_id=uhc.staked_room_id AND s.user_id=uhc.user_id AND s.card_id=uhc.card_id AND s.status=\'active\' WHERE uhc.user_id=? AND uhc.staked_room_id IS NOT NULL AND s.id IS NULL');
    $orphans->execute([$userId]);
    $orphanCards = $orphans->fetchAll(PDO::FETCH_COLUMN);
    if (!$rows && !$orphanCards) return;

    $pdo->beginTransaction();
    try {
        foreach ($rows as $row) {
            $roomId = (int)$row['room_id'];
            $status = (string)($row['status'] ?? '');
            if ($status === '' || in_array($status, ['finished', 'cancelled'], true)) {
                hero_cards_settle_room($pdo, $roomId);
            } elseif ($status === 'waiting' && empty($row['seat'])) {
                hero_stake_release($pdo, $roomId, $userId);
            }
        }
        if ($orphanCards) {
            $pdo->prepare('UPDATE user_hero_cards uhc LEFT JOIN hero_card_stakes s ON s.room_id=uhc.staked_room_id AND s.user_id=uhc.user_id AND s.card_id=uhc.card_id AND s.status=\'active\' SET uhc.staked_room_id=NULL WHERE uhc.user_id=? AND uhc.staked_room_id IS NOT NULL AND s.id IS NULL')
                ->execute([$userId]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
}

/* ─────────────────────── Удача героя ─────────────────────── */

/**
 * «Близость» костей к комбинации: больше — лучше. Сотни — сколько костей уже стоят как надо,
 * единицы — сумма, и она важна только там, где за неё дают очки.
 */
function hero_closeness(array $dice, string $combo): int
{
    $dice = array_map('intval', $dice);
    $counts = array_count_values($dice);
    $sum = array_sum($dice);
    $faces = hero_school_faces();
    if (isset($faces[$combo])) return (int)($counts[$faces[$combo]] ?? 0) * 100;
    $sorted = array_values($counts);
    rsort($sorted);
    $top = $sorted[0] ?? 0;
    $second = $sorted[1] ?? 0;
    $run = static function (array $sequences) use ($counts): int {
        $best = 0;
        foreach ($sequences as $seq) {
            $have = 0;
            foreach ($seq as $v) if (isset($counts[$v])) $have++;
            $best = max($best, $have);
        }
        return $best;
    };
    return match ($combo) {
        'poker' => $top * 100,
        // Каре — ровно четыре: пятая такая же кость его ломает
        'four_kind' => $top === 5 ? 399 : $top * 100 + ($top === 4 ? $sum : 0),
        'full_house' => (min(3, $top) + min(2, $second)) * 100 + ($top === 3 && $second === 2 ? $sum : 0),
        'large_straight' => $run([[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]]) * 100,
        'small_straight' => $run([[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]]) * 100,
        default => $sum,
    };
}

function hero_school_faces(): array
{
    return ['ones' => 1, 'twos' => 2, 'threes' => 3, 'fours' => 4, 'fives' => 5, 'sixes' => 6];
}

/**
 * Собирает ли игрок эту комбинацию: судим по костям, которые он отложил. Отложил две
 * шестёрки — карта единиц в этом броске молчит и не мешает.
 */
function hero_combo_fits_held(string $combo, array $dice, array $held): bool
{
    $kept = [];
    foreach (array_values($dice) as $i => $value) if (!empty($held[$i])) $kept[] = (int)$value;
    if (!$kept) return true;
    $counts = array_count_values($kept);
    $top = max($counts);
    $faces = hero_school_faces();
    if (isset($faces[$combo])) return ($counts[$faces[$combo]] ?? 0) === $top;
    return match ($combo) {
        'poker', 'four_kind' => count($counts) === 1 || $top >= 3,
        'full_house' => count($counts) <= 2,
        'large_straight', 'small_straight' => $top === 1 && (!array_diff($kept, [1, 2, 3, 4, 5]) || !array_diff($kept, [2, 3, 4, 5, 6])),
        default => min($kept) >= 4,
    };
}

/**
 * Чего бросок уже стоит по открытым строкам. Карта не меняет бросок на другой, если он
 * от этого подешевеет: выпавший сам стрит или три шестёрки не пропадут ради двоек.
 */
function hero_roll_worth(array $dice, array $available): int
{
    $faces = hero_school_faces();
    $counts = array_count_values(array_map('intval', $dice));
    $worth = 0;
    foreach (array_keys($available) as $key) {
        if (isset($faces[$key])) $worth = max($worth, (($counts[$faces[$key]] ?? 0) - 2) * $faces[$key]);
        elseif ($key !== 'chance') {
            $score = score_classic_category($dice, (string)$key, 1);
            if ($score['valid']) $worth = max($worth, (int)$score['points']);
        }
    }
    return $worth;
}

/** Ещё $tries попыток тем же броском: лучшая для комбинации или null, если лучше не стало. */
function hero_better_roll(array $currentDice, array $held, array $dice, string $combo, array $available, int $tries): ?array
{
    $best = $dice;
    $worth = hero_roll_worth($dice, $available);
    for ($i = 0; $i < $tries; $i++) {
        $try = roll_dice($currentDice, $held);
        if (hero_closeness($try, $combo) > hero_closeness($best, $combo) && hero_roll_worth($try, $available) >= $worth) $best = $try;
    }
    return $best === $dice ? null : array_values($best);
}

/**
 * Карты колоды помогают каждому броску. Для каждой их комбинации, которая ещё не записана
 * и которую игрок сейчас собирает, с шансом, равным её силе, бросок повторяется
 * hero_help_rolls раз и остаётся лучший. За бросок помогает одна карта; какая первая —
 * случайно, «Любая» последней: сумму легко улучшить всегда, и она забирала бы все попытки.
 * Возвращает null, если ни одна карта не помогла.
 */
function hero_help_roll(PDO $pdo, array $room, int $userId, array $currentDice, array $held, array $dice): ?array
{
    if (!hero_room_allows_cards($room) || !in_array(false, $held, true)) return null;
    $stakes = hero_active_stakes($pdo, (int)$room['id'], $userId);
    if (!$stakes) return null;
    $available = classic_available_categories($pdo, $room, $userId);
    $order = [];
    foreach (hero_deck_combos($stakes) as $combo => $power) {
        if (isset($available[$combo]) && hero_combo_fits_held((string)$combo, $currentDice, $held)) $order[] = [$combo === 'chance' ? 1 : 0, random_int(0, 1000000), (string)$combo, $power];
    }
    sort($order);
    foreach ($order as [, , $combo, $power]) {
        if (random_int(1, 100) > $power) continue;
        $better = hero_better_roll($currentDice, $held, $dice, $combo, $available, hero_setting('hero_help_rolls'));
        if ($better === null) continue;
        $hero = hero_stake_of($stakes, $combo);
        $pdo->prepare('UPDATE hero_card_stakes SET helped=helped+1 WHERE id=?')->execute([(int)$hero['id']]);
        return ['dice' => $better, 'combo' => $combo, 'name' => (string)$available[$combo]['name'], 'card_id' => (int)$hero['card_id']];
    }
    return null;
}

/** Карта колоды, которая отвечает за комбинацию. */
function hero_stake_of(array $stakes, string $combo): array
{
    foreach ($stakes as $stake) if ((string)$stake['combo_key'] === $combo) return $stake;
    return $stakes[0];
}

/** Боевая колода игрока за этим столом: активные ставки по порядку. */
function hero_active_stakes(PDO $pdo, int $roomId, int $userId, bool $forUpdate = false): array
{
    $stmt = $pdo->prepare("SELECT * FROM hero_card_stakes WHERE room_id=? AND user_id=? AND status='active' ORDER BY id" . ($forUpdate ? ' FOR UPDATE' : ''));
    $stmt->execute([$roomId, $userId]);
    return $stmt->fetchAll();
}

/** Сила по комбинациям колоды: [combo => %], сильнейшие первыми. */
function hero_deck_combos(array $stakes): array
{
    $combos = [];
    foreach ($stakes as $stake) $combos[(string)$stake['combo_key']] = max($combos[(string)$stake['combo_key']] ?? 0, (int)$stake['luck_pct']);
    arsort($combos);
    return $combos;
}

/**
 * На что сейчас может сработать удача: комбинации колоды, которые ещё не записаны
 * и играются в этом этапе. Если таких нет, удача всё равно работает — на лучший
 * результат среди открытых строк.
 */
function hero_luck_targets(array $stakes, array $available): array
{
    $combos = hero_deck_combos($stakes);
    $targets = array_filter($combos, static fn($_pct, $combo) => isset($available[$combo]), ARRAY_FILTER_USE_BOTH);
    return $targets ?: ['' => $combos ? max($combos) : 0];
}

/**
 * Кнопка «Удача»: hero_luck_uses() раз за школу и столько же за вторую часть. Срабатывает
 * всегда: незафиксированные кости бросаются ещё hero_luck_rolls() раза и остаётся лучший
 * вариант — для выбранной комбинации колоды, а если подходящих открытых нет, по лучшим
 * очкам среди открытых строк. Если лучше не стало, заряд не тратится.
 */
function hero_luck_roll(PDO $pdo, array $room, int $userId, array $currentDice, array $held, array $firstDice, int $rollsUsed, ?string $target = null): array
{
    $stakes = hero_active_stakes($pdo, (int)$room['id'], $userId, true);
    if (!$stakes) throw new RuntimeException('В этой партии у вас нет карт.');
    $stage = classic_stage_for_round($room, (int)$room['current_round']);
    $column = $stage === 'school' ? 'luck_school_used' : 'luck_main_used';
    if (max(array_map(static fn($s) => (int)$s[$column], $stakes)) >= hero_luck_uses()) throw new RuntimeException($stage === 'school' ? 'Удача героя в школе уже использована.' : 'Удача героя в покерной части уже использована.');
    if (!in_array(false, $held, true)) throw new RuntimeException('Отпустите хотя бы одну кость, чтобы сработала удача.');

    $available = classic_available_categories($pdo, $room, $userId);
    $targets = hero_luck_targets($stakes, $available);
    $combo = $target !== null && isset($targets[$target]) ? $target : (string)array_key_first($targets);
    $tries = hero_luck_rolls();
    if ($combo !== '') {
        $better = hero_better_roll($currentDice, $held, $firstDice, $combo, $available, $tries);
    } else {
        $score = static function (array $dice) use ($available, $rollsUsed): array {
            $best = PHP_INT_MIN;
            foreach (array_keys($available) as $key) {
                $best = max($best, (int)(score_classic_category($dice, (string)$key, $rollsUsed)['points'] ?? 0));
            }
            return [$best, array_sum($dice)];
        };
        $best = $firstDice;
        for ($i = 0; $i < $tries; $i++) {
            $try = roll_dice($currentDice, $held);
            if ($score($try) > $score($best)) $best = $try;
        }
        $better = $best === $firstDice ? null : array_values($best);
    }

    $hero = $combo !== '' ? hero_stake_of($stakes, $combo) : $stakes[0];
    if ($better !== null) {
        // Заряд общий на всю колоду, поэтому отметка ставится на всех её картах сразу
        $pdo->prepare("UPDATE hero_card_stakes SET $column=$column+1 WHERE room_id=? AND user_id=? AND status='active'")->execute([(int)$room['id'], $userId]);
        $pdo->prepare('UPDATE hero_card_stakes SET luck_fired=luck_fired+1 WHERE id=?')->execute([(int)$hero['id']]);
    }
    // first/second — бросок до удачи и лучший из новых, чтобы игрок видел, что она сделала (это его же кости)
    return ['fired' => true, 'improved' => $better !== null, 'dice' => $better ?? $firstDice, 'first' => array_values($firstDice), 'second' => $better,
        'target' => $combo !== '' ? (string)classic_category_catalog()[$combo]['name'] : 'лучший результат', 'combo' => $combo, 'tries' => $tries, 'card_id' => (int)$hero['card_id'], 'stage' => $stage];
}

/**
 * Карты в состоянии стола. Своя колода — целиком, с шансами и тем, на что сейчас
 * сработает удача. Чужая — только число карт: какие они и сколько помогли, видно после партии.
 */
function hero_room_state(PDO $pdo, array $room, int $viewerId): ?array
{
    if (!hero_room_allows_cards($room)) return null;
    $stmt = $pdo->prepare('SELECT * FROM hero_card_stakes WHERE room_id=? ORDER BY id');
    $stmt->execute([(int)$room['id']]);
    $cards = hero_cards_all($pdo);
    $catalog = classic_category_catalog();
    $over = in_array((string)$room['status'], ['finished', 'cancelled'], true);
    $decks = [];
    foreach ($stmt->fetchAll() as $stake) $decks[(int)$stake['user_id']][] = $stake;

    $training = hero_room_is_training($room);
    $out = ['enabled' => true, 'training' => $training, 'loss' => $training ? 0 : hero_loss_cards(), 'mine' => null, 'others' => []];
    foreach ($decks as $ownerId => $stakes) {
        $statuses = array_column($stakes, 'status');
        $entry = [
            'user_id' => $ownerId,
            'count' => count($stakes),
            // Итог колоды: хоть одна карта ушла — проигрыш
            'status' => in_array('lost', $statuses, true) ? 'lost' : (in_array('won', $statuses, true) ? 'won' : (in_array('active', $statuses, true) ? 'active' : 'returned')),
        ];
        if ($ownerId === $viewerId || $over) {
            $won = [];
            foreach ($stakes as $stake) if ((string)$stake['status'] === 'lost' && (int)$stake['burned'] === 0 && (int)($stake['transferred_to'] ?? 0) === $viewerId) $won[] = (int)$stake['card_id'];
            $perks = [];
            if ($won) {
                // Выигранная карта: сразу показать, что на обороте есть бонус (если она ещё у игрока)
                $ownedNow = hero_user_cards($pdo, $viewerId);
                $perks = hero_perks_for_user($pdo, $viewerId, array_values(array_filter($won, static fn($id) => isset($ownedNow[$id]))));
            }
            $entry['cards'] = [];
            foreach ($stakes as $stake) {
                $card = $cards[(int)$stake['card_id']] ?? null;
                if (!$card) continue;
                $pub = hero_card_public($card);
                $combo = (string)$stake['combo_key'];
                $pub['combo'] = $combo;
                $pub['combo_name'] = (string)($catalog[$combo]['name'] ?? '');
                $pub['luck'] = (int)$stake['luck_pct'];
                $pub['helped'] = (int)$stake['helped'];
                $pub['luck_fired'] = (int)$stake['luck_fired'];
                $pub['status'] = (string)$stake['status'];
                $pub['burned'] = (int)$stake['burned'] === 1;
                if (isset($perks[(int)$stake['card_id']])) $pub['perk'] = $perks[(int)$stake['card_id']];
                $entry['cards'][] = $pub;
            }
        }
        if ($ownerId !== $viewerId) {
            if ($training) {
                // ИИ не нажимает кнопку «Удача» на экране: по этим счётчикам стол покажет, что он ею воспользовался
                $entry['luck_used'] = max(array_map('intval', array_column($stakes, 'luck_school_used'))) + max(array_map('intval', array_column($stakes, 'luck_main_used')));
            }
            $out['others'][] = $entry;
            continue;
        }

        $uses = hero_luck_uses();
        $school = max(array_map('intval', array_column($stakes, 'luck_school_used')));
        $main = max(array_map('intval', array_column($stakes, 'luck_main_used')));
        $entry['luck_used'] = $school + $main;
        $entry['helped'] = array_sum(array_map('intval', array_column($stakes, 'helped')));
        $entry['luck_school_left'] = max(0, $uses - $school);
        $entry['luck_main_left'] = max(0, $uses - $main);
        $entry['luck_tries'] = hero_luck_rolls();
        $entry['luck_available'] = false;
        $entry['targets'] = [];
        if (!$over && $entry['status'] === 'active' && (string)$room['status'] === 'playing') {
            $stage = classic_stage_for_round($room, (int)$room['current_round']);
            $entry['luck_available'] = ($stage === 'school' ? $entry['luck_school_left'] : $entry['luck_main_left']) > 0;
            foreach (hero_luck_targets($stakes, classic_available_categories($pdo, $room, $viewerId)) as $combo => $pct) {
                $entry['targets'][] = ['combo' => (string)$combo, 'name' => $combo !== '' ? (string)$catalog[$combo]['name'] : 'Лучший результат', 'luck' => (int)$pct];
            }
        }
        $entry['luck'] = $entry['targets'][0]['luck'] ?? max(array_map('intval', array_column($stakes, 'luck_pct')));
        $out['mine'] = $entry;
    }
    return $out;
}


/* ─────────────────── Админка ─────────────────── */

/** «1 карта», «3 карты», «5 карт». */
function hero_cards_word(int $n): string
{
    $mod10 = $n % 10; $mod100 = $n % 100;
    if ($mod10 === 1 && $mod100 !== 11) return 'карта';
    if ($mod10 >= 2 && $mod10 <= 4 && ($mod100 < 12 || $mod100 > 14)) return 'карты';
    return 'карт';
}

/** Сколько активных ставок держит эта карта: такие карты нельзя выключить. */
function hero_card_active_stakes(PDO $pdo, int $cardId): int
{
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM hero_card_stakes WHERE card_id=? AND status='active'");
    $stmt->execute([$cardId]);
    return (int)$stmt->fetchColumn();
}

/** Выдать пак вне очереди: бонусный, недельную очередь не задерживает. */
function hero_admin_give_pack(PDO $pdo, int $userId): int
{
    $pdo->beginTransaction();
    try {
        $pdo->prepare('SELECT id FROM users WHERE id=? FOR UPDATE')->execute([$userId]);
        $given = hero_grant_bonus_packs($pdo, $userId, 1, 'admin', 'admin', 'Новый пак карточек', 'Вам выдали пак карт героев. Откройте его в коллекции!');
        if ($given === 0) throw new RuntimeException('У игрока уже 50 неоткрытых бонусных паков.');
        $pdo->commit();
        return $given;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

/** Выдать карту. Дубли, как и везде, не копятся. */
function hero_admin_give_card(PDO $pdo, int $userId, int $cardId): void
{
    $card = hero_cards_all($pdo, true)[$cardId] ?? null;
    if (!$card) throw new RuntimeException('Карта не найдена или выключена.');
    $pdo->beginTransaction();
    try {
        $pdo->prepare('SELECT id FROM users WHERE id=? FOR UPDATE')->execute([$userId]);
        if (isset(hero_user_cards($pdo, $userId, true)[$cardId])) throw new RuntimeException('Эта карта у игрока уже есть.');
        $pdo->prepare("INSERT INTO user_hero_cards (user_id,card_id,source) VALUES (?,?,'admin')")->execute([$userId, $cardId]);
        hero_log($pdo, $userId, $cardId, 'admin_give');
        reward_add($pdo, $userId, 'card', 'Новая карта героя', 'Подарок от клуба', [['type' => 'card', 'card_id' => $cardId]], '/collection.php?card=' . $cardId, 'В коллекцию');
        create_notification($pdo, $userId, 'hero_card_won', 'Новая карта героя', 'Вам выдали карту «' . (string)$card['name'] . '».', '/collection.php', 'hero_admin_give:' . $userId . ':' . $cardId . ':' . time());
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    hero_collector_check($pdo, $userId);
}

/** Забрать карту. Карту, которая стоит на столе, забрать нельзя. */
function hero_admin_take_card(PDO $pdo, int $userId, int $cardId): void
{
    $pdo->beginTransaction();
    try {
        $pdo->prepare('SELECT id FROM users WHERE id=? FOR UPDATE')->execute([$userId]);
        $owned = hero_user_cards($pdo, $userId, true);
        if (!isset($owned[$cardId])) throw new RuntimeException('Этой карты у игрока нет.');
        if ($owned[$cardId]['staked_room_id'] !== null) throw new RuntimeException('Карта сейчас стоит на столе #' . (int)$owned[$cardId]['staked_room_id'] . '. Дождитесь конца партии.');
        $pdo->prepare('DELETE FROM user_hero_cards WHERE user_id=? AND card_id=?')->execute([$userId, $cardId]);
        hero_log($pdo, $userId, $cardId, 'admin_take');
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

/** Сводка для админки. */
function hero_admin_stats(PDO $pdo): array
{
    $one = static fn(string $sql) => (int)$pdo->query($sql)->fetchColumn();
    return [
        'owned' => $one('SELECT COUNT(*) FROM user_hero_cards'),
        'players' => $one('SELECT COUNT(DISTINCT user_id) FROM user_hero_cards'),
        'packs_opened' => $one('SELECT COUNT(*) FROM hero_packs WHERE opened_at IS NOT NULL'),
        'packs_waiting' => $one('SELECT COUNT(*) FROM hero_packs WHERE opened_at IS NULL'),
        'stakes_active' => $one("SELECT COUNT(*) FROM hero_card_stakes WHERE status='active'"),
        'games' => $one("SELECT COUNT(DISTINCT room_id) FROM hero_card_stakes WHERE status IN ('won','lost')"),
        'burned' => $one('SELECT COUNT(*) FROM hero_card_stakes WHERE burned=1'),
        'collectors' => $one('SELECT COUNT(*) FROM users WHERE hero_collector_at IS NOT NULL'),
    ];
}

/** Подписи действий в журнале карт. */
function hero_log_action_name(string $action): string
{
    return [
        'pack' => 'Из пака', 'pack_duplicate' => 'Повтор из пака (не добавлен)', 'stake' => 'Поставил на стол',
        'unstake' => 'Снял со стола', 'returned' => 'Вернулась владельцу', 'won' => 'Выиграл у соперника',
        'won_duplicate' => 'Выиграл повтор (не добавлен)', 'lost' => 'Проиграл',
        'admin_give' => 'Выдал админ', 'admin_take' => 'Забрал админ',
    ][$action] ?? $action;
}

