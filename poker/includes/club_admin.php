<?php
declare(strict_types=1);

/**
 * Админка клуба: сводка, игроки, столы, чат, каталоги (скины, ники, подарки,
 * монеты, гифки, задания, лиги), сезоны и настройки игры.
 *
 * Работает через внутренний мост из админки Кооператива. Каталоги описаны
 * схемой: по ней проверяются данные и рисуются формы, поэтому новое поле
 * добавляется в одном месте. Ошибки для админа — RuntimeException.
 */

const CADMIN_MAX_BALANCE = 10_000_000;
const CADMIN_RARITIES = ['common' => 'Обычная', 'rare' => 'Редкая', 'epic' => 'Эпическая', 'legendary' => 'Легендарная', 'mythic' => 'Мифическая'];
const CADMIN_ICONS = ['gift' => 'Подарок', 'dice' => 'Кость', 'trophy' => 'Кубок', 'crown' => 'Корона', 'coins' => 'Монеты', 'chat' => 'Чат', 'friends' => 'Друзья', 'cards' => 'Карты', 'missions' => 'Задание', 'league' => 'Щит лиги', 'rating' => 'Рейтинг'];

/* ───────────── Каталоги ───────────── */

function cadmin_entities(): array
{
    $price = ['key' => 'price_dice', 'label' => 'Цена, кости', 'type' => 'number', 'min' => 0, 'max' => 1000000, 'hint' => '0 — бесплатно', 'default' => 0];
    $rarity = ['key' => 'rarity', 'label' => 'Редкость', 'type' => 'select', 'options' => CADMIN_RARITIES, 'default' => 'common'];
    $active = ['key' => 'is_active', 'label' => 'Показывать игрокам', 'type' => 'bool', 'default' => 1];
    $badge = ['key' => 'badge', 'label' => 'Метка', 'type' => 'text', 'max' => 40, 'hint' => 'Например: Хит. Можно не заполнять'];
    $color = static fn(string $key, string $label, string $default): array => ['key' => $key, 'label' => $label, 'type' => 'color', 'default' => $default];

    return [
        'dice_skins' => [
            'title' => 'Скины костей', 'one' => 'скин', 'group' => 'shop', 'name' => 'name', 'price' => 'price_dice',
            'hint' => 'Как выглядят кости игрока на столе. Картинка кости собирается из цветов сама.',
            'slug' => 'slug', 'owners' => 'SELECT skin_id, COUNT(*) FROM user_dice_skins GROUP BY skin_id',
            'fields' => [
                ['key' => 'name', 'label' => 'Название', 'type' => 'text', 'max' => 80, 'required' => true],
                ['key' => 'description', 'label' => 'Описание', 'type' => 'textarea', 'max' => 180],
                $color('face_color', 'Грань', '#F3E8C9'), $color('pip_color', 'Точки', '#17130E'), $color('edge_color', 'Ребро', '#C7A45A'), $color('glow_color', 'Свечение', '#DDBA68'),
                ['key' => 'material', 'label' => 'Материал', 'type' => 'select', 'default' => 'classic', 'options' => ['classic' => 'Слоновая кость', 'emerald' => 'Изумруд', 'gold' => 'Золото', 'obsidian' => 'Обсидиан', 'ruby' => 'Рубин', 'amethyst' => 'Аметист', 'sapphire' => 'Сапфир', 'frost' => 'Лёд', 'magma' => 'Магма', 'galaxy' => 'Галактика']],
                $rarity, $price, $badge, $active,
            ],
        ],
        'nickname_colors' => [
            'title' => 'Эффекты ников', 'one' => 'эффект', 'group' => 'shop', 'name' => 'name', 'price' => 'price_dice',
            'hint' => 'Цвет и анимация ника в игре. У тех, кто уже купил, правка применится сразу.',
            'owners' => 'SELECT color_id, COUNT(*) FROM user_nickname_colors GROUP BY color_id',
            'fields' => [
                ['key' => 'name', 'label' => 'Название', 'type' => 'text', 'max' => 60, 'required' => true],
                ['key' => 'description', 'label' => 'Описание', 'type' => 'textarea', 'max' => 180],
                ['key' => 'effect', 'label' => 'Эффект', 'type' => 'select', 'default' => 'gradient', 'options' => [
                    'solid' => 'Ровный цвет', 'gradient' => 'Перелив', 'gold' => 'Золото', 'neon' => 'Неон', 'emerald' => 'Изумруд', 'aurora' => 'Северное сияние', 'fire' => 'Огонь', 'ice' => 'Лёд',
                    'galaxy' => 'Галактика', 'toxic' => 'Токсичный', 'hologram' => 'Голограмма', 'rainbow' => 'Радуга', 'royal' => 'Королевский', 'plasma' => 'Плазма', 'shadow' => 'Тень', 'void' => 'Бездна',
                    'cyber' => 'Кибер', 'crystal' => 'Хрусталь', 'blood' => 'Кровавая луна', 'electric' => 'Электричество', 'celestial' => 'Небесный', 'prism' => 'Призма', 'magma' => 'Магма', 'frostfire' => 'Лёд и пламя']],
                $color('hex_color', 'Цвет 1', '#F7D774'), $color('secondary_color', 'Цвет 2', '#F0A93C'), $color('tertiary_color', 'Цвет 3', '#FFF3C4'),
                $rarity, $price, $badge, $active,
            ],
        ],
        'combo_gif_sets' => [
            'title' => 'Наборы гифок', 'one' => 'набор', 'group' => 'shop', 'name' => 'name', 'price' => 'price_dice',
            'hint' => 'Гифки, которые всплывают на столе после записи очков. В наборе от одной до трёх.',
            'owners' => 'SELECT set_id, COUNT(*) FROM user_combo_gif_sets GROUP BY set_id', 'gifs' => true,
            'fields' => [
                ['key' => 'name', 'label' => 'Название', 'type' => 'text', 'max' => 120, 'required' => true],
                ['key' => 'description', 'label' => 'Описание', 'type' => 'textarea', 'max' => 500],
                ['default' => 100] + $price, $active,
            ],
        ],
        'friend_gift_catalog' => [
            'title' => 'Подарки друзьям', 'one' => 'подарок', 'group' => 'shop', 'name' => 'title', 'price' => 'price_dice',
            'hint' => 'Игрок платит костями, друг получает награду.',
            'owners' => 'SELECT catalog_id, COUNT(*) FROM friend_gifts GROUP BY catalog_id', 'owners_word' => 'подарили', 'locked' => true,
            'fields' => [
                ['key' => 'title', 'label' => 'Название', 'type' => 'text', 'max' => 80, 'required' => true],
                ['key' => 'description', 'label' => 'Описание', 'type' => 'textarea', 'max' => 180],
                ['key' => 'icon', 'label' => 'Значок', 'type' => 'select', 'options' => CADMIN_ICONS, 'default' => 'gift'],
                $rarity, ['min' => 1, 'hint' => '', 'default' => 15] + $price,
                ['key' => 'reward_coins', 'label' => 'Друг получит монет', 'type' => 'number', 'min' => 0, 'max' => 1000000, 'default' => 0],
                ['key' => 'reward_dice', 'label' => 'Друг получит костей', 'type' => 'number', 'min' => 0, 'max' => 100000, 'default' => 0, 'hint' => 'Не больше цены'],
                $active,
            ],
        ],
        'coin_packages' => [
            'title' => 'Монеты за кости', 'one' => 'набор', 'group' => 'shop', 'name' => 'title', 'price' => 'price_dice',
            'hint' => 'Обмен костей на монеты в магазине.',
            'fields' => [
                ['key' => 'title', 'label' => 'Название', 'type' => 'text', 'max' => 80, 'required' => true],
                ['key' => 'coins_amount', 'label' => 'Монет', 'type' => 'number', 'min' => 1, 'max' => 100000000, 'default' => 1000],
                ['key' => 'bonus_percent', 'label' => 'Бонус, %', 'type' => 'number', 'min' => 0, 'max' => 200, 'default' => 0],
                ['min' => 1, 'hint' => '', 'default' => 10] + $price, $badge, $active,
            ],
        ],
        'daily_tasks' => [
            'title' => 'Задания дня', 'one' => 'задание', 'group' => 'rewards', 'name' => 'title', 'slug' => 'task_key',
            'hint' => 'Обновляются каждый день. Игрок сам забирает награду.',
            'fields' => [
                ['key' => 'title', 'label' => 'Название', 'type' => 'text', 'max' => 100, 'required' => true],
                ['key' => 'description', 'label' => 'Описание', 'type' => 'textarea', 'max' => 255],
                ['key' => 'task_type', 'label' => 'Что засчитывать', 'type' => 'select', 'default' => 'play_games', 'options' => ['play_games' => 'Сыгранные партии', 'win_games' => 'Победы', 'chat_messages' => 'Сообщения в чате', 'send_gifts' => 'Подарки друзьям', 'score_points' => 'Набранные очки']],
                ['key' => 'target_value', 'label' => 'Сколько нужно', 'type' => 'number', 'min' => 1, 'max' => 100000, 'default' => 1],
                ['key' => 'reward_coins', 'label' => 'Награда, монеты', 'type' => 'number', 'min' => 0, 'max' => 1000000, 'default' => 500],
                ['key' => 'reward_dice', 'label' => 'Награда, кости', 'type' => 'number', 'min' => 0, 'max' => 10000, 'default' => 0],
                ['key' => 'icon', 'label' => 'Значок', 'type' => 'select', 'options' => CADMIN_ICONS, 'default' => 'dice'],
                $active,
            ],
        ],
        'league_definitions' => [
            'title' => 'Лиги', 'one' => 'лигу', 'group' => 'rewards', 'name' => 'name', 'slug' => 'league_key', 'order' => 'min_rating,id', 'sortable' => false,
            'hint' => 'Лига зависит от рейтинга. Награда выдаётся один раз при первом входе в лигу.',
            'fields' => [
                ['key' => 'name', 'label' => 'Название', 'type' => 'text', 'max' => 80, 'required' => true],
                ['key' => 'short_name', 'label' => 'Коротко', 'type' => 'text', 'max' => 40, 'required' => true, 'hint' => 'Одно слово: Бронза, Золото'],
                ['key' => 'min_rating', 'label' => 'С какого рейтинга', 'type' => 'number', 'min' => 0, 'max' => 1000000, 'default' => 0],
                ['key' => 'icon', 'label' => 'Знак на щите', 'type' => 'text', 'max' => 12, 'hint' => 'До трёх символов: III, V, ♛', 'default' => 'I'],
                ['key' => 'css_class', 'label' => 'Цвет', 'type' => 'select', 'default' => 'bronze', 'options' => ['bronze' => 'Бронза', 'silver' => 'Серебро', 'gold' => 'Золото', 'elite' => 'Элита', 'legend' => 'Легенда']],
                ['key' => 'reward_coins', 'label' => 'Награда, монеты', 'type' => 'number', 'min' => 0, 'max' => 10000000, 'default' => 0],
                ['key' => 'reward_dice', 'label' => 'Награда, кости', 'type' => 'number', 'min' => 0, 'max' => 100000, 'default' => 0],
                ['key' => 'reward_xp', 'label' => 'Награда, опыт', 'type' => 'number', 'min' => 0, 'max' => 100000, 'default' => 0],
                $active,
            ],
        ],
    ];
}

function cadmin_entity(string $key): array
{
    $all = cadmin_entities();
    if (!isset($all[$key])) throw new RuntimeException('Неизвестный раздел.');
    return $all[$key] + ['table' => $key, 'order' => 'sort_order,id', 'sortable' => true];
}

/** Список каталогов для меню: сколько записей и сколько видно игрокам. */
function cadmin_catalogs(PDO $pdo): array
{
    $out = [];
    foreach (cadmin_entities() as $key => $e) {
        $row = $pdo->query("SELECT COUNT(*) total, COALESCE(SUM(is_active),0) active FROM `$key`")->fetch();
        $out[] = ['key' => $key, 'title' => $e['title'], 'group' => $e['group'], 'total' => (int)$row['total'], 'active' => (int)$row['active']];
    }
    return $out;
}

/** Есть ли файл гифки на диске: набор без файлов показывать игрокам нельзя. */
function cadmin_gif_exists(string $path): bool
{
    if (preg_match('~^/gif\.php\?f=([a-f0-9]{32}\.gif)$~', $path, $m)) return is_file(dirname(__DIR__) . '/storage/gifs/' . $m[1]);
    return str_starts_with($path, '/assets/gifs/') && !str_contains($path, '..') && is_file(dirname(__DIR__) . $path);
}

function cadmin_catalog(PDO $pdo, string $key): array
{
    $e = cadmin_entity($key);
    $owners = isset($e['owners']) ? $pdo->query($e['owners'])->fetchAll(PDO::FETCH_KEY_PAIR) : [];
    $gifs = [];
    if (!empty($e['gifs'])) {
        foreach ($pdo->query('SELECT set_id, slot_no, positive_self_path FROM combo_gif_items WHERE is_active=1 ORDER BY set_id, slot_no') as $g) {
            if (cadmin_gif_exists((string)$g['positive_self_path'])) $gifs[(int)$g['set_id']][] = app_url((string)$g['positive_self_path']);
        }
    }
    $rows = [];
    foreach ($pdo->query("SELECT * FROM `{$e['table']}` ORDER BY {$e['order']}")->fetchAll() as $r) {
        $row = ['id' => (int)$r['id'], 'owners' => (int)($owners[$r['id']] ?? 0)];
        foreach ($e['fields'] as $f) {
            $value = $r[$f['key']] ?? '';
            $row[$f['key']] = $f['type'] === 'number' ? (int)$value : ($f['type'] === 'bool' ? (int)$value === 1 : (string)$value);
        }
        if (!empty($e['gifs'])) {
            $row['gifs'] = $gifs[$row['id']] ?? [];
            $row['own'] = str_starts_with((string)$r['positive_self_path'], '/gif.php');
            // Набор из игры, для которого файлов нет, можно заполнить своими гифками
            $row['uploaded'] = $row['own'] || !cadmin_gif_exists((string)$r['positive_self_path']);
        }
        $row['system'] = cadmin_is_system($key, $r);
        $rows[] = $row;
    }
    $fields = array_map(static function (array $f): array {
        if (isset($f['options'])) {
            $list = [];
            foreach ($f['options'] as $value => $label) $list[] = ['value' => (string)$value, 'label' => $label];
            $f['options'] = $list;
        }
        return $f;
    }, $e['fields']);
    return ['key' => $key, 'title' => $e['title'], 'one' => $e['one'], 'hint' => $e['hint'], 'name' => $e['name'], 'price' => $e['price'] ?? null,
        'sortable' => $e['sortable'], 'gifs' => !empty($e['gifs']), 'owners_word' => $e['owners_word'] ?? 'купили', 'has_owners' => isset($e['owners']), 'fields' => $fields, 'rows' => $rows];
}

/** Записи, на которых держится игра: их нельзя скрыть или удалить. */
function cadmin_is_system(string $key, array $row): string
{
    if ($key === 'dice_skins' && $row['slug'] === 'classic-ivory') return 'Этот скин получает каждый новый игрок.';
    if ($key === 'nickname_colors' && $row['effect'] === 'collector') return 'Награда за полную коллекцию героев. В магазине не продаётся.';
    if ($key === 'nickname_colors' && $row['effect'] === 'solid' && (int)$row['price_dice'] === 0) return 'Обычный ник по умолчанию.';
    if ($key === 'league_definitions' && (int)$row['min_rating'] === 0) return 'Стартовая лига: с неё начинают все.';
    return '';
}

/** Проверить одно поле по схеме. */
function cadmin_value(array $f, mixed $raw): string|int
{
    $label = '«' . $f['label'] . '»';
    switch ($f['type']) {
        case 'bool':
            return !empty($raw) && $raw !== 'false' ? 1 : 0;
        case 'number':
            if (is_string($raw)) $raw = trim(str_replace([' ', "\u{00a0}"], '', $raw));
            if (!is_int($raw) && !(is_string($raw) && preg_match('/^-?\d{1,12}$/', $raw)) && !(is_float($raw) && floor($raw) === $raw)) throw new RuntimeException($label . ': нужно целое число.');
            $value = (int)$raw;
            if ($value < $f['min'] || $value > $f['max']) throw new RuntimeException($label . ': от ' . $f['min'] . ' до ' . number_format($f['max'], 0, '', ' ') . '.');
            return $value;
        case 'color':
            $value = strtoupper(trim(is_string($raw) ? $raw : ''));
            if (!preg_match('/^#[0-9A-F]{6}$/', $value)) throw new RuntimeException($label . ': выберите цвет.');
            return $value;
        case 'select':
            $value = is_string($raw) ? $raw : '';
            if (!isset($f['options'][$value])) throw new RuntimeException($label . ': выберите вариант из списка.');
            return $value;
    }
    $value = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', is_scalar($raw) ? (string)$raw : '') ?? '');
    if (!empty($f['required']) && $value === '') throw new RuntimeException('Заполните поле ' . $label . '.');
    if (mb_strlen($value) > $f['max']) throw new RuntimeException($label . ': не длиннее ' . $f['max'] . ' символов.');
    return $value;
}

/** Ключ записи из названия: латиница, без повторов. Админу он не нужен и не показывается. */
function cadmin_slug(PDO $pdo, string $table, string $column, string $name): string
{
    $map = ['а'=>'a','б'=>'b','в'=>'v','г'=>'g','д'=>'d','е'=>'e','ё'=>'e','ж'=>'zh','з'=>'z','и'=>'i','й'=>'y','к'=>'k','л'=>'l','м'=>'m','н'=>'n','о'=>'o','п'=>'p','р'=>'r','с'=>'s','т'=>'t','у'=>'u','ф'=>'f','х'=>'h','ц'=>'c','ч'=>'ch','ш'=>'sh','щ'=>'sch','ъ'=>'','ы'=>'y','ь'=>'','э'=>'e','ю'=>'yu','я'=>'ya'];
    $base = substr(trim(preg_replace('/[^a-z0-9]+/', '-', strtr(mb_strtolower($name), $map)) ?? '', '-'), 0, 24) ?: 'item';
    $stmt = $pdo->prepare("SELECT 1 FROM `$table` WHERE `$column`=?");
    for ($i = 0; $i < 50; $i++) {
        $slug = $base . ($i ? '-' . ($i + 1) : '');
        $stmt->execute([$slug]);
        if (!$stmt->fetchColumn()) return $slug;
    }
    return $base . '-' . bin2hex(random_bytes(3));
}

function cadmin_row(PDO $pdo, array $e, int $id): array
{
    $stmt = $pdo->prepare("SELECT * FROM `{$e['table']}` WHERE id=? FOR UPDATE");
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) throw new RuntimeException('Запись не найдена. Обновите страницу.');
    return $row;
}

function cadmin_catalog_save(PDO $pdo, array $in): array
{
    $key = (string)($in['entity'] ?? '');
    $e = cadmin_entity($key);
    $data = is_array($in['row'] ?? null) ? $in['row'] : [];
    $id = (int)($in['id'] ?? 0);
    $old = $id > 0 ? cadmin_row($pdo, $e, $id) : null;
    $values = [];
    foreach ($e['fields'] as $f) {
        // Служебный эффект коллекционера не выбирается из списка, но и не теряется при правке
        if ($old && $f['key'] === 'effect' && $old['effect'] === 'collector') { $values['effect'] = 'collector'; continue; }
        $values[$f['key']] = cadmin_value($f, $data[$f['key']] ?? ($old[$f['key']] ?? ($f['default'] ?? '')));
    }
    $system = $old ? cadmin_is_system($key, $old) : '';
    if ($system !== '') {
        if ((int)$old['is_active'] !== $values['is_active']) throw new RuntimeException(((int)$old['is_active'] === 1 ? 'Скрыть нельзя. ' : 'Показать нельзя. ') . $system);
        if (isset($values['price_dice']) && $values['price_dice'] !== (int)$old['price_dice']) throw new RuntimeException('Цену менять нельзя. ' . $system);
        if ($key === 'league_definitions' && $values['min_rating'] !== 0) throw new RuntimeException('Рейтинг менять нельзя. ' . $system);
    }
    if ($key === 'friend_gift_catalog' && $values['reward_dice'] > $values['price_dice']) {
        throw new RuntimeException('Костей в подарке не может быть больше цены: иначе игроки будут дарить их друг другу и получать бесплатно.');
    }
    if ($key === 'friend_gift_catalog' && $values['reward_dice'] + $values['reward_coins'] <= 0) throw new RuntimeException('Укажите, что получит друг: монеты или кости.');
    if ($key === 'daily_tasks' && $values['reward_dice'] + $values['reward_coins'] <= 0) throw new RuntimeException('Укажите награду: монеты или кости.');
    if ($key === 'league_definitions') {
        $same = $pdo->prepare('SELECT name FROM league_definitions WHERE min_rating=? AND id<>?');
        $same->execute([$values['min_rating'], $id]);
        if ($other = $same->fetchColumn()) throw new RuntimeException('С этого рейтинга уже начинается «' . $other . '».');
        $values['sort_order'] = min(1000000, $values['min_rating']);
    }
    if ($key === 'combo_gif_sets' && $values['price_dice'] === 0 && (!$old || (int)$old['price_dice'] > 0)) {
        throw new RuntimeException('Бесплатный набор уже есть, его получают все. Укажите цену от 1.');
    }
    if ($key === 'combo_gif_sets' && $old && (int)$old['price_dice'] === 0 && ($values['price_dice'] > 0 || !$values['is_active'])) {
        throw new RuntimeException('Это стартовый набор всех игроков: он всегда бесплатный и включённый.');
    }

    if ($key === 'combo_gif_sets' && $old && $values['is_active'] && empty($in['gifs']) && !cadmin_gif_exists((string)$old['positive_self_path'])) {
        throw new RuntimeException('В наборе нет гифок. Сначала загрузите хотя бы одну.');
    }

    if ($old) {
        $pdo->prepare("UPDATE `{$e['table']}` SET " . implode(',', array_map(static fn($c) => "`$c`=?", array_keys($values))) . ' WHERE id=?')
            ->execute([...array_values($values), $id]);
    } else {
        if (isset($e['slug'])) $values[$e['slug']] = cadmin_slug($pdo, $e['table'], $e['slug'], (string)$values[$e['name']]);
        $values['sort_order'] ??= (int)$pdo->query("SELECT COALESCE(MAX(sort_order),0)+10 FROM `{$e['table']}`")->fetchColumn();
        if ($key === 'combo_gif_sets') {
            if (empty($in['gifs']) || !is_array($in['gifs'])) throw new RuntimeException('Добавьте хотя бы одну гифку.');
            foreach (['positive_self_path', 'positive_opponent_path', 'negative_self_path', 'negative_opponent_path'] as $c) $values[$c] = '';
        }
        $pdo->prepare("INSERT INTO `{$e['table']}` (`" . implode('`,`', array_keys($values)) . '`) VALUES (' . implode(',', array_fill(0, count($values), '?')) . ')')
            ->execute(array_values($values));
        $id = (int)$pdo->lastInsertId();
    }
    if ($key === 'nickname_colors' && $old) {
        $pdo->prepare('UPDATE users SET nickname_color=?,nickname_color_secondary=?,nickname_color_tertiary=?,nickname_effect=? WHERE nickname_style_id=?')
            ->execute([$values['hex_color'], $values['secondary_color'], $values['tertiary_color'], $values['effect'], $id]);
    }
    if ($key === 'combo_gif_sets' && !empty($in['gifs']) && is_array($in['gifs'])) {
        // Набор из папки игры собирается сам: его гифки меняются вместе с папкой
        if ($old && str_starts_with((string)$old['positive_self_path'], '/assets/gifs/') && cadmin_gif_exists((string)$old['positive_self_path'])) throw new RuntimeException('Гифки этого набора пришли вместе с игрой. Чтобы показать другие, добавьте новый набор.');
        cadmin_store_gifs($pdo, $id, $in['gifs']);
    }
    $name = (string)$values[$e['name']];
    return ['message' => $old ? 'Сохранено: «' . $name . '».' : 'Добавлено: «' . $name . '».', 'id' => $id];
}

/** Принять одну гифку: файл лежит в storage/gifs, наружу его отдаёт gif.php. */
function cadmin_gif_upload(array $in): array
{
    $data = is_string($in['image'] ?? null) ? $in['image'] : '';
    if (str_contains(substr($data, 0, 60), ',')) $data = substr($data, strpos($data, ',') + 1);
    $bytes = base64_decode($data, true);
    if ($bytes === false || $bytes === '') throw new RuntimeException('Файл повреждён. Выберите другой.');
    if (strlen($bytes) > 5 * 1024 * 1024) throw new RuntimeException('Гифка больше 5 МБ. Сожмите её.');
    $info = @getimagesizefromstring($bytes);
    if (!$info || $info[2] !== IMAGETYPE_GIF) throw new RuntimeException('Нужен файл GIF.');
    if ($info[0] < 80 || $info[1] < 80 || $info[0] > 1200 || $info[1] > 1200) throw new RuntimeException('Размер гифки — от 80 до 1200 пикселей по стороне.');
    $dir = storage_dir('gifs');
    $file = substr(hash('sha256', $bytes), 0, 32) . '.gif';
    if (!is_file($dir . '/' . $file)) {
        $tmp = $dir . '/' . $file . '.' . bin2hex(random_bytes(4)) . '.part';
        if (@file_put_contents($tmp, $bytes) !== strlen($bytes) || !@rename($tmp, $dir . '/' . $file)) {
            @unlink($tmp);
            throw new RuntimeException('Не удалось сохранить гифку.');
        }
    }
    return ['message' => 'Гифка загружена.', 'url' => app_url('/gif.php?f=' . $file)];
}

/** Записать состав набора: адреса загруженных гифок по порядку. */
function cadmin_store_gifs(PDO $pdo, int $setId, array $gifs): void
{
    $gifs = array_values($gifs);
    if (count($gifs) > 3) throw new RuntimeException('В наборе не больше трёх гифок.');
    $have = $pdo->prepare('SELECT positive_self_path FROM combo_gif_items WHERE set_id=?');
    $have->execute([$setId]);
    $have = $have->fetchAll(PDO::FETCH_COLUMN);
    $paths = [];
    foreach ($gifs as $url) {
        $url = is_string($url) ? $url : '';
        // Либо свежая загрузка, либо гифка, которая уже стоит в этом наборе
        $own = array_values(array_filter($have, static fn($p): bool => app_url((string)$p) === $url));
        if ($own) { $paths[] = (string)$own[0]; continue; }
        if (!preg_match('~/gif\.php\?f=([a-f0-9]{32}\.gif)$~', $url, $m) || !is_file(dirname(__DIR__) . '/storage/gifs/' . $m[1])) throw new RuntimeException('Гифка не найдена. Загрузите её ещё раз.');
        $paths[] = '/gif.php?f=' . $m[1];
    }
    if (count(array_unique($paths)) !== count($paths)) throw new RuntimeException('В наборе две одинаковые гифки.');
    $item = $pdo->prepare(
        'INSERT INTO combo_gif_items (set_id,slot_no,positive_self_path,positive_opponent_path,negative_self_path,negative_opponent_path,is_active) VALUES (?,?,?,?,?,?,1)
         ON DUPLICATE KEY UPDATE positive_self_path=VALUES(positive_self_path),positive_opponent_path=VALUES(positive_opponent_path),negative_self_path=VALUES(negative_self_path),negative_opponent_path=VALUES(negative_opponent_path),is_active=1'
    );
    foreach ($paths as $i => $path) $item->execute([$setId, $i + 1, $path, $path, $path, $path]);
    $pdo->prepare('UPDATE combo_gif_items SET is_active=0 WHERE set_id=? AND slot_no>?')->execute([$setId, count($paths)]);
    $second = $paths[1] ?? $paths[0];
    $pdo->prepare('UPDATE combo_gif_sets SET positive_self_path=?,positive_opponent_path=?,negative_self_path=?,negative_opponent_path=? WHERE id=?')
        ->execute([$paths[0], $second, $second, $paths[0], $setId]);
}

function cadmin_catalog_delete(PDO $pdo, array $in): array
{
    $key = (string)($in['entity'] ?? '');
    $e = cadmin_entity($key);
    $id = (int)($in['id'] ?? 0);
    $row = cadmin_row($pdo, $e, $id);
    if (($why = cadmin_is_system($key, $row)) !== '') throw new RuntimeException('Удалить нельзя. ' . $why);
    if ($key === 'combo_gif_sets' && !str_starts_with((string)$row['positive_self_path'], '/gif.php')) {
        throw new RuntimeException('Этот набор пришёл вместе с игрой: его можно только скрыть.');
    }
    if (isset($e['owners'])) {
        $owners = $pdo->query($e['owners'])->fetchAll(PDO::FETCH_KEY_PAIR);
        $n = (int)($owners[$id] ?? 0);
        if ($n > 0) throw new RuntimeException($key === 'friend_gift_catalog'
            ? 'Этот подарок уже дарили (' . $n . '). Скройте его: история сохранится.'
            : 'Это есть у игроков (' . $n . '). Скройте: в магазине не будет, а купившие ничего не потеряют.');
    }
    $pdo->prepare("DELETE FROM `{$e['table']}` WHERE id=?")->execute([$id]);
    return ['message' => 'Удалено: «' . $row[$e['name']] . '».'];
}

function cadmin_catalog_toggle(PDO $pdo, array $in): array
{
    $key = (string)($in['entity'] ?? '');
    $e = cadmin_entity($key);
    $row = cadmin_row($pdo, $e, (int)($in['id'] ?? 0));
    if (($why = cadmin_is_system($key, $row)) !== '') throw new RuntimeException($why);
    if ($key === 'combo_gif_sets' && (int)$row['price_dice'] === 0) throw new RuntimeException('Это стартовый набор всех игроков: он всегда включён.');
    $on = (int)$row['is_active'] !== 1;
    if ($on && $key === 'combo_gif_sets' && !cadmin_gif_exists((string)$row['positive_self_path'])) throw new RuntimeException('В наборе нет гифок. Откройте его и загрузите хотя бы одну.');
    $pdo->prepare("UPDATE `{$e['table']}` SET is_active=? WHERE id=?")->execute([$on ? 1 : 0, (int)$row['id']]);
    return ['message' => '«' . $row[$e['name']] . '» ' . ($on ? 'видно игрокам.' : 'скрыто.')];
}

/** Новый порядок: список id сверху вниз. */
function cadmin_catalog_sort(PDO $pdo, array $in): array
{
    $e = cadmin_entity((string)($in['entity'] ?? ''));
    if (!$e['sortable']) throw new RuntimeException('Порядок здесь задаёт рейтинг.');
    $ids = array_values(array_unique(array_map('intval', is_array($in['ids'] ?? null) ? $in['ids'] : [])));
    $known = array_map('intval', $pdo->query("SELECT id FROM `{$e['table']}` FOR UPDATE")->fetchAll(PDO::FETCH_COLUMN));
    if (count($ids) !== count($known) || array_diff($ids, $known)) throw new RuntimeException('Список изменился. Обновите страницу и попробуйте снова.');
    $stmt = $pdo->prepare("UPDATE `{$e['table']}` SET sort_order=? WHERE id=?");
    foreach ($ids as $i => $id) $stmt->execute([($i + 1) * 10, $id]);
    return ['message' => 'Порядок сохранён.'];
}

/* ───────────── Настройки ───────────── */

function cadmin_setting_groups(): array
{
    $num = static fn(string $key, string $label, int $min, int $max, int $default, string $hint = ''): array => compact('key', 'label', 'min', 'max', 'default', 'hint') + ['type' => 'number'];
    $bool = static fn(string $key, string $label, int $default, string $hint = ''): array => compact('key', 'label', 'default', 'hint') + ['type' => 'bool'];
    $text = static fn(string $key, string $label, int $max, string $default, string $hint = ''): array => compact('key', 'label', 'max', 'default', 'hint') + ['type' => 'text'];
    return [
        ['key' => 'game', 'title' => 'Партия', 'hint' => 'Правила за обычным столом', 'fields' => [
            $num('game_turn_seconds', 'Время на ход, сек', 15, 120, 60, 'Не успел — ход записывается сам'),
            $num('combo_gif_delay_seconds', 'Показ гифки, сек', 1, 8, 3, 'Пауза после записи очков'),
            $num('room_invite_expire_minutes', 'Приглашение живёт, мин', 5, 180, 30),
            $num('leave_penalty_percent', 'Штраф за выход, % от ставки', 0, 500, 50, 'Снимается с того, кто бросил партию'),
            $num('abandon_reward_first', 'Оставшемуся за 1-й побег, %', 0, 100, 50, 'Награда тому, от кого ушёл соперник'),
            $num('abandon_reward_second', 'За 2-й побег, %', 0, 100, 30),
            $num('abandon_reward_third', 'За 3-й побег, %', 0, 100, 10),
            $num('abandon_reward_daily_limit', 'Таких наград в день', 0, 3, 3),
        ]],
        ['key' => 'ai', 'title' => 'Игра с ИИ', 'hint' => 'Соперники, которые садятся сразу', 'fields' => [
            $bool('bot_tables_enabled', 'Игра с ИИ включена', 1),
            $num('bot_think_seconds', 'Думает над ходом, сек', 1, 12, 3),
            $num('bot_tables_target', 'Столов наготове', 1, 20, 5, 'Чем больше, тем быстрее старт, когда играют сразу многие'),
        ]],
        ['key' => 'spectators', 'title' => 'Зрители', 'hint' => 'Любую идущую партию можно смотреть вживую', 'fields' => [
            $bool('spectators_enabled', 'Смотреть чужие партии можно', 1),
            $bool('spectators_chat_enabled', 'Зрители пишут в чат стола', 1, 'Игрок может скрыть зрителей у себя в меню стола'),
            $num('spectators_limit', 'Зрителей у одного стола', 5, 1000, 100),
        ]],
        ['key' => 'referral', 'title' => 'Приглашения друзей', 'hint' => 'Паки карточек за друга, который пришёл в игру по ссылке', 'fields' => [
            $bool('referral_enabled', 'Награда за приглашённых включена', 1),
            $num('referral_packs', 'Паков за друга', 1, 10, 2),
            $num('referral_monthly_limit', 'Оплачиваемых друзей в месяц на игрока', 1, 1000, 10, 'Защита от накрутки'),
            $bool('referral_after_game', 'Награда после первой партии друга', 0, 'Выключено — паки приходят сразу после регистрации. Включите, если появятся пустые аккаунты ради паков'),
        ]],
        ['key' => 'social', 'title' => 'Чат и друзья', 'hint' => '', 'fields' => [
            $bool('lobby_chat_enabled', 'Общий чат в лобби', 1),
            $bool('notification_center_enabled', 'Колокольчик с уведомлениями', 1),
            $num('friend_gift_daily_limit', 'Подарков в день от игрока', 1, 100, 10),
        ]],
        ['key' => 'sound', 'title' => 'Музыка', 'hint' => 'За игровым столом', 'fields' => [
            $bool('table_music_enabled', 'Музыка за столом', 1, 'Игрок может выключить у себя'),
            $num('table_music_volume', 'Громкость, %', 0, 100, 22),
        ]],
        ['key' => 'news', 'title' => 'Объявление', 'hint' => 'Строка над страницами игры', 'fields' => [
            $text('header_announcement', 'Текст', 120, '', 'Пусто — строки нет'),
            $text('header_announcement_url', 'Ссылка', 255, '', 'Не обязательно. Адрес страницы или сайта'),
        ]],
        ['key' => 'service', 'title' => 'Обслуживание', 'hint' => 'Закрыть игру на время работ', 'fields' => [
            $bool('maintenance_mode', 'Игра закрыта на обслуживание', 0, 'Игроки увидят сообщение вместо игры'),
            $text('maintenance_message', 'Что увидят игроки', 500, 'Идут технические работы. Скоро вернёмся.'),
        ]],
        ['key' => 'season', 'title' => 'Сезоны', 'hint' => 'Рейтинг обнуляется, лучшие попадают в историю', 'fields' => [
            $bool('season_enabled', 'Сезоны включены', 0),
            $num('season_duration_months', 'Длина сезона, мес', 1, 12, 3),
            $num('season_reset_rating', 'Рейтинг после сброса', 0, 1000000, 0),
            $text('season_name_pattern', 'Название', 100, 'Сезон {n}', '{n} заменится номером'),
        ]],
    ];
}

function cadmin_settings(PDO $pdo): array
{
    $stored = $pdo->query('SELECT setting_key, setting_value FROM settings')->fetchAll(PDO::FETCH_KEY_PAIR);
    $groups = [];
    foreach (cadmin_setting_groups() as $g) {
        foreach ($g['fields'] as &$f) {
            $value = $stored[$f['key']] ?? (string)$f['default'];
            $f['value'] = $f['type'] === 'number' ? (int)$value : ($f['type'] === 'bool' ? $value === '1' : (string)$value);
        }
        unset($f);
        $groups[] = $g;
    }
    $season = $pdo->query("SELECT id, name, starts_at, ends_at FROM seasons WHERE status='active' ORDER BY id DESC LIMIT 1")->fetch() ?: null;
    $history = $pdo->query(
        "SELECT s.id, s.name, s.finished_at, (SELECT COUNT(*) FROM season_results r WHERE r.season_id=s.id) players,
                (SELECT u.username FROM season_results r JOIN users u ON u.id=r.user_id WHERE r.season_id=s.id ORDER BY r.final_rank LIMIT 1) winner
         FROM seasons s WHERE s.status='finished' ORDER BY s.id DESC LIMIT 8"
    )->fetchAll();
    return ['groups' => $groups, 'season' => $season ? ['name' => (string)$season['name'], 'starts' => date('d.m.Y', strtotime((string)$season['starts_at'])), 'ends' => $season['ends_at'] ? date('Y-m-d', strtotime((string)$season['ends_at'])) : ''] : null,
        'season_history' => array_map(static fn(array $s): array => ['name' => (string)$s['name'], 'finished' => $s['finished_at'] ? date('d.m.Y', strtotime((string)$s['finished_at'])) : '', 'players' => (int)$s['players'], 'winner' => (string)($s['winner'] ?? '')], $history)];
}

function cadmin_settings_save(PDO $pdo, array $in): array
{
    $groups = array_column(cadmin_setting_groups(), null, 'key');
    $group = $groups[(string)($in['group'] ?? '')] ?? null;
    if (!$group) throw new RuntimeException('Неизвестный раздел настроек.');
    $data = is_array($in['values'] ?? null) ? $in['values'] : [];
    $values = [];
    foreach ($group['fields'] as $f) {
        if (array_key_exists($f['key'], $data)) $values[$f['key']] = (string)cadmin_value($f, $data[$f['key']]);
    }
    if (isset($values['header_announcement_url']) && $values['header_announcement_url'] !== '') {
        $safe = safe_link_url($values['header_announcement_url']);
        if ($safe === '') throw new RuntimeException('Ссылка должна начинаться с https:// или с «/».');
        $values['header_announcement_url'] = $safe;
    }
    if (isset($values['season_name_pattern']) && $values['season_name_pattern'] === '') $values['season_name_pattern'] = 'Сезон {n}';
    $save = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    if ($group['key'] === 'season') {
        $ends = trim((string)($data['season_ends'] ?? ''));
        $time = $ends !== '' ? strtotime($ends . ' 23:59:00') : false;
        if ($ends !== '' && ($time === false || $time <= time())) throw new RuntimeException('Дата конца сезона должна быть в будущем.');
        $on = ($values['season_enabled'] ?? setting('season_enabled', '0')) === '1';
        if ($on && $time === false) $time = strtotime('+' . (int)($values['season_duration_months'] ?? 3) . ' months');
        $values['season_next_reset_at'] = $time !== false ? date('Y-m-d H:i:s', $time) : '';
        if ($time !== false) $pdo->prepare("UPDATE seasons SET ends_at=?, reset_rating=? WHERE status='active'")->execute([date('Y-m-d H:i:s', $time), (int)($values['season_reset_rating'] ?? 0)]);
    }
    foreach ($values as $key => $value) $save->execute([$key, $value]);
    return ['message' => 'Сохранено: ' . mb_strtolower($group['title']) . '.'];
}

/* ───────────── Сводка, столы, чат ───────────── */

function cadmin_rooms(PDO $pdo, string $status = ''): array
{
    $where = match ($status) {
        'live' => "r.status IN ('waiting','playing')",
        'finished' => "r.status='finished'",
        'cancelled' => "r.status='cancelled'",
        default => '1=1',
    };
    // Пустые столы ИИ, которые ждут игрока, — техническая заготовка, в списке они только мешают
    $rows = $pdo->query(
        "SELECT r.id, r.name, r.status, r.entry_fee, r.total_rounds, r.current_round, r.max_players, r.card_stakes, r.card_training, r.tournament_match_id, r.created_at, r.finished_at, r.finish_reason, w.username AS winner
         FROM game_rooms r JOIN users c ON c.id=r.creator_id LEFT JOIN users w ON w.id=r.winner_id
         WHERE $where AND NOT (c.is_bot=1 AND r.status IN ('waiting','cancelled'))
         ORDER BY FIELD(r.status,'playing','waiting') DESC, r.id DESC LIMIT 80"
    )->fetchAll();
    $players = [];
    if ($rows) {
        $ids = implode(',', array_map(static fn(array $r): int => (int)$r['id'], $rows));
        foreach ($pdo->query("SELECT p.room_id, u.id, u.username, u.is_bot, p.total_score, p.left_at FROM game_players p JOIN users u ON u.id=p.user_id WHERE p.room_id IN ($ids) ORDER BY p.seat_no") as $p) {
            $players[(int)$p['room_id']][] = ['id' => (int)$p['id'], 'name' => (string)$p['username'], 'bot' => (int)$p['is_bot'] === 1, 'score' => (int)$p['total_score'], 'left' => $p['left_at'] !== null];
        }
    }
    $viewers = $rows ? $pdo->query("SELECT room_id,COUNT(*) FROM room_spectators WHERE room_id IN ($ids) AND last_seen>=NOW()-INTERVAL " . SPECTATOR_SEEN_SECONDS . " SECOND GROUP BY room_id")->fetchAll(PDO::FETCH_KEY_PAIR) : [];
    $names = ['waiting' => 'Ждёт игроков', 'playing' => 'Идёт', 'finished' => 'Сыграна', 'cancelled' => 'Отменена'];
    return ['rooms' => array_map(static fn(array $r): array => [
        'id' => (int)$r['id'], 'name' => (string)$r['name'], 'status' => (string)$r['status'], 'status_name' => $names[$r['status']] ?? '',
        'entry_fee' => (int)$r['entry_fee'], 'rounds' => (int)$r['total_rounds'], 'round' => (int)$r['current_round'], 'seats' => (int)$r['max_players'],
        'cards' => (int)$r['card_stakes'] === 1, 'training' => (int)$r['card_training'] === 1, 'viewers' => $viewers[(int)$r['id']] ?? 0, 'tournament' => !empty($r['tournament_match_id']), 'winner' => (string)($r['winner'] ?? ''),
        'at' => date('d.m H:i', strtotime((string)($r['finished_at'] ?: $r['created_at']))), 'players' => $players[(int)$r['id']] ?? [],
    ], $rows)];
}

function cadmin_room_cancel(PDO $pdo, int $roomId): array
{
    $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    if (!$room) throw new RuntimeException('Стол не найден.');
    if (!empty($room['tournament_match_id'])) throw new RuntimeException('Это матч турнира. Откройте раздел «Турниры»: там можно решить матч или отменить турнир.');
    if ($room['status'] === 'playing') {
        finish_room_cancelled($pdo, $roomId);
        return ['message' => 'Партия отменена. Ставки и карты вернулись игрокам.'];
    }
    if ($room['status'] !== 'waiting') throw new RuntimeException('Партия уже закончилась.');
    $pdo->prepare("UPDATE game_rooms SET status='cancelled',finished_at=NOW() WHERE id=?")->execute([$roomId]);
    hero_stake_release($pdo, $roomId);
    if (function_exists('live_publish')) live_publish($roomId);
    return ['message' => 'Стол закрыт.'];
}

function cadmin_chat(PDO $pdo): array
{
    $rows = $pdo->query(
        "SELECT m.id, m.message, m.created_at, u.id AS user_id, u.username, u.chat_muted_until, u.is_banned
         FROM chat_messages m JOIN users u ON u.id=m.user_id WHERE m.channel='lobby' ORDER BY m.id DESC LIMIT 100"
    )->fetchAll();
    return ['enabled' => setting('lobby_chat_enabled', '1') === '1', 'messages' => array_map(static fn(array $m): array => [
        'id' => (int)$m['id'], 'text' => (string)$m['message'], 'at' => date('d.m H:i', strtotime((string)$m['created_at'])), 'user_id' => (int)$m['user_id'], 'user' => (string)$m['username'],
        'muted' => $m['chat_muted_until'] !== null && strtotime((string)$m['chat_muted_until']) > time(), 'banned' => (int)$m['is_banned'] === 1,
    ], $rows)];
}

function cadmin_overview(PDO $pdo): array
{
    $one = static fn(string $sql): int => (int)$pdo->query($sql)->fetchColumn();
    $people = 'u.is_bot=0';
    $byDay = $pdo->query("SELECT DATE(finished_at) d, COUNT(*) c FROM game_rooms WHERE status='finished' AND finished_at>=DATE_SUB(CURDATE(),INTERVAL 13 DAY) GROUP BY DATE(finished_at)")->fetchAll(PDO::FETCH_KEY_PAIR);
    $days = [];
    for ($i = 13; $i >= 0; $i--) { $d = date('Y-m-d', strtotime("-$i day")); $days[] = ['day' => date('d.m', strtotime($d)), 'games' => (int)($byDay[$d] ?? 0)]; }
    $claims = $one("SELECT COUNT(*) FROM tournament_prize_claims WHERE status IN ('contacts','ready')");
    $stuck = $one("SELECT COUNT(*) FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id WHERE m.stuck_flagged=1 AND m.status IN ('ready','playing') AND t.status='running'");
    $art = $one('SELECT COUNT(*) FROM hero_cards WHERE is_active=1');
    $noArt = 0;
    foreach ($pdo->query('SELECT code FROM hero_cards WHERE is_active=1')->fetchAll(PDO::FETCH_COLUMN) as $code) if (hero_card_art_url((string)$code) === '') $noArt++;
    $todo = [];
    if (!storage_ready()) $todo[] = ['tone' => 'bad', 'text' => 'Картинки и гифки не загрузятся: сервер не разрешает игре сохранять файлы. Нужно пересобрать её: docker compose up -d --build poker', 'go' => 'overview'];
    if ($claims > 0) $todo[] = ['tone' => 'warn', 'text' => 'Призы ждут отправки: ' . $claims, 'go' => 'tournaments', 'count' => $claims];
    if ($stuck > 0) $todo[] = ['tone' => 'bad', 'text' => 'Матчи турнира ждут решения: ' . $stuck, 'go' => 'tournaments', 'count' => $stuck];
    if (setting('maintenance_mode', '0') === '1') $todo[] = ['tone' => 'bad', 'text' => 'Игра закрыта на обслуживание', 'go' => 'settings'];
    if (setting('bot_tables_enabled', '1') !== '1') $todo[] = ['tone' => 'info', 'text' => 'Игра с ИИ выключена', 'go' => 'settings'];
    if (!hero_cards_enabled()) $todo[] = ['tone' => 'info', 'text' => 'Карточки героев выключены', 'go' => 'cards'];
    if ($noArt > 0) $todo[] = ['tone' => 'info', 'text' => 'Героев без рисунка: ' . $noArt . ' из ' . $art, 'go' => 'cards'];
    return [
        'stats' => [
            'players' => $one("SELECT COUNT(*) FROM users u WHERE $people"), 'online' => $one("SELECT COUNT(*) FROM users u WHERE $people AND u.last_seen>=DATE_SUB(NOW(),INTERVAL 5 MINUTE)"),
            'new_week' => $one("SELECT COUNT(*) FROM users u WHERE $people AND u.created_at>=DATE_SUB(NOW(),INTERVAL 7 DAY)"), 'active_week' => $one("SELECT COUNT(*) FROM users u WHERE $people AND u.last_seen>=DATE_SUB(NOW(),INTERVAL 7 DAY)"),
            'playing' => $one("SELECT COUNT(*) FROM game_rooms WHERE status='playing'"), 'waiting' => $one("SELECT COUNT(*) FROM game_rooms r JOIN users u ON u.id=r.creator_id WHERE r.status='waiting' AND $people"),
            'games_today' => $one("SELECT COUNT(*) FROM game_rooms WHERE status='finished' AND finished_at>=CURDATE()"), 'tournaments' => $one("SELECT COUNT(*) FROM tournaments WHERE status IN ('announced','registration','checkin','running')"),
            'coins' => $one("SELECT COALESCE(SUM(coins),0) FROM users u WHERE $people"), 'dice' => $one("SELECT COALESCE(SUM(dice_currency),0) FROM users u WHERE $people"),
        ],
        'days' => $days, 'todo' => $todo, 'catalogs' => cadmin_catalogs($pdo),
        'version' => trim((string)@file_get_contents(dirname(__DIR__) . '/VERSION')),
    ];
}

/* ───────────── Игроки ───────────── */

function cadmin_player_row(array $u): array
{
    $muted = $u['chat_muted_until'] !== null && strtotime((string)$u['chat_muted_until']) > time();
    return [
        'id' => (int)$u['id'], 'username' => (string)$u['username'], 'avatar' => avatar_clean($u['avatar'] ?? ''), 'coop_user_id' => $u['coop_user_id'] !== null ? (int)$u['coop_user_id'] : null,
        'coins' => (int)$u['coins'], 'dice' => (int)$u['dice_currency'], 'level' => (int)$u['level'], 'rating' => (int)$u['rating'], 'wins' => (int)$u['wins'], 'losses' => (int)$u['losses'],
        'banned' => (int)$u['is_banned'] === 1, 'ban_reason' => (string)$u['ban_reason'], 'muted' => $muted ? date('d.m H:i', strtotime((string)$u['chat_muted_until'])) : '',
        'warnings' => (int)$u['chat_warning_count'], 'online' => $u['last_seen'] !== null && strtotime((string)$u['last_seen']) > time() - 300,
        'last_seen' => $u['last_seen'] ? date('d.m.Y H:i', strtotime((string)$u['last_seen'])) : '', 'created' => date('d.m.Y', strtotime((string)$u['created_at'])),
        'cards' => (int)($u['cards'] ?? 0),
    ];
}

function cadmin_players(PDO $pdo, array $in): array
{
    $where = ['u.is_bot=0'];
    $args = [];
    $q = mb_substr(trim((string)($in['q'] ?? '')), 0, 60);
    if ($q !== '') {
        $like = '%' . addcslashes($q, '%_\\') . '%';
        if (ctype_digit($q)) { $where[] = '(u.username LIKE ? OR u.id=? OR u.coop_user_id=?)'; array_push($args, $like, (int)$q, (int)$q); }
        else { $where[] = 'u.username LIKE ?'; $args[] = ltrim($like, '@'); }
    }
    $where[] = match ((string)($in['filter'] ?? '')) {
        'online' => 'u.last_seen>=DATE_SUB(NOW(),INTERVAL 5 MINUTE)', 'banned' => 'u.is_banned=1', 'muted' => 'u.chat_muted_until>NOW()', default => '1=1',
    };
    $order = match ((string)($in['sort'] ?? '')) { 'coins' => 'u.coins DESC', 'rating' => 'u.rating DESC', 'new' => 'u.id DESC', default => 'u.last_seen IS NULL, u.last_seen DESC' };
    $page = max(1, min(1000, (int)($in['page'] ?? 1)));
    $sql = implode(' AND ', $where);
    $count = $pdo->prepare("SELECT COUNT(*) FROM users u WHERE $sql");
    $count->execute($args);
    $total = (int)$count->fetchColumn();
    $stmt = $pdo->prepare("SELECT u.*, (SELECT COUNT(*) FROM user_hero_cards c WHERE c.user_id=u.id) cards FROM users u WHERE $sql ORDER BY $order, u.id DESC LIMIT 30 OFFSET " . (($page - 1) * 30));
    $stmt->execute($args);
    return ['total' => $total, 'page' => $page, 'pages' => max(1, (int)ceil($total / 30)), 'players' => array_map('cadmin_player_row', $stmt->fetchAll())];
}

function cadmin_player_get(PDO $pdo, int $id, bool $lock = false): array
{
    $stmt = $pdo->prepare('SELECT u.*, (SELECT COUNT(*) FROM user_hero_cards c WHERE c.user_id=u.id) cards FROM users u WHERE u.id=? AND u.is_bot=0' . ($lock ? ' FOR UPDATE' : ''));
    $stmt->execute([$id]);
    $u = $stmt->fetch();
    if (!$u) throw new RuntimeException('Игрок не найден.');
    return $u;
}

/** Кто привёл игрока и скольких привёл он сам: сразу видно, если кто-то накручивает паки. */
function cadmin_player_referral(PDO $pdo, int $id): array
{
    $stmt = $pdo->prepare('SELECT u.id,u.username FROM referrals r JOIN users u ON u.id=r.inviter_id WHERE r.invited_id=?');
    $stmt->execute([$id]);
    $by = $stmt->fetch();
    $stmt = $pdo->prepare('SELECT COUNT(*) friends,COALESCE(SUM(packs),0) packs FROM referrals WHERE inviter_id=?');
    $stmt->execute([$id]);
    $own = $stmt->fetch();
    return ['invited_by' => $by ? (string)$by['username'] : '', 'invited' => (int)$own['friends'], 'invited_packs' => (int)$own['packs']];
}

function cadmin_player(PDO $pdo, int $id): array
{
    $u = cadmin_player_get($pdo, $id);
    $games = $pdo->prepare(
        "SELECT r.id, r.name, r.status, r.entry_fee, r.winner_id, r.card_stakes, r.card_training, COALESCE(r.finished_at,r.created_at) at, p.total_score,
                (SELECT GROUP_CONCAT(o.username SEPARATOR ', ') FROM game_players op JOIN users o ON o.id=op.user_id WHERE op.room_id=r.id AND op.user_id<>p.user_id) rivals
         FROM game_players p JOIN game_rooms r ON r.id=p.room_id WHERE p.user_id=? AND r.status IN ('playing','finished') ORDER BY r.id DESC LIMIT 12"
    );
    $games->execute([$id]);
    $league = league_info((int)$u['rating']);
    return [
        'player' => cadmin_player_row($u) + ['league' => (string)($league['name'] ?? $league['short'] ?? ''), 'collector' => !empty($u['hero_collector_at'])] + cadmin_player_referral($pdo, $id),
        'games' => array_map(static fn(array $g): array => ['id' => (int)$g['id'], 'name' => (string)$g['name'], 'rivals' => (string)($g['rivals'] ?? ''), 'fee' => (int)$g['entry_fee'], 'cards' => (int)$g['card_stakes'] === 1, 'training' => (int)$g['card_training'] === 1,
            'score' => (int)$g['total_score'], 'result' => $g['status'] === 'playing' ? 'playing' : ((int)$g['winner_id'] === $id ? 'win' : 'loss'), 'at' => date('d.m H:i', strtotime((string)$g['at']))], $games->fetchAll()),
    ];
}

function cadmin_player_action(PDO $pdo, string $action, array $in): array
{
    $u = cadmin_player_get($pdo, (int)($in['id'] ?? 0), true);
    $id = (int)$u['id'];
    $name = (string)$u['username'];
    $reason = mb_substr(trim((string)($in['reason'] ?? '')), 0, 200);
    switch ($action) {
        case 'player_balance': {
            $field = (string)($in['field'] ?? '');
            $column = ['coins' => 'coins', 'dice' => 'dice_currency'][$field] ?? null;
            if (!$column) throw new RuntimeException('Выберите монеты или кости.');
            $delta = cadmin_value(['label' => 'Сколько', 'type' => 'number', 'min' => -CADMIN_MAX_BALANCE, 'max' => CADMIN_MAX_BALANCE], $in['amount'] ?? '');
            if ($delta === 0) throw new RuntimeException('Введите число больше нуля.');
            $before = (int)$u[$column];
            $after = max(0, $before + $delta);
            if ($after > 1000000000) throw new RuntimeException('Слишком большой баланс.');
            $pdo->prepare("UPDATE users SET `$column`=? WHERE id=?")->execute([$after, $id]);
            $word = $field === 'coins' ? 'монет' : 'костей';
            if ($delta > 0 && !empty($in['notify'])) {
                create_notification($pdo, $id, 'admin_bonus', 'Начисление от клуба', '+' . number_format($delta, 0, '', ' ') . ' ' . $word . ($reason !== '' ? '. ' . $reason : ''), '/lobby.php');
                reward_add($pdo, $id, 'bonus', 'Подарок от клуба', $reason, [['type' => $field, 'amount' => $delta]]);
            }
            return ['message' => $name . ': было ' . number_format($before, 0, '', ' ') . ', стало ' . number_format($after, 0, '', ' ') . ' ' . $word . '.'];
        }
        case 'player_ban':
            if ((int)$u['is_banned'] === 1) throw new RuntimeException('Игрок уже заблокирован.');
            $pdo->prepare('UPDATE users SET is_banned=1, ban_reason=?, banned_at=NOW() WHERE id=?')->execute([$reason !== '' ? $reason : 'Нарушение правил клуба', $id]);
            player_ban_cleanup($pdo, $id);
            return ['message' => $name . ' заблокирован. Партии и турниры закрыты по правилам выхода.'];
        case 'player_unban':
            $pdo->prepare("UPDATE users SET is_banned=0, ban_reason='', banned_at=NULL WHERE id=?")->execute([$id]);
            return ['message' => $name . ' снова может играть.'];
        case 'player_mute': {
            $minutes = cadmin_value(['label' => 'Минут', 'type' => 'number', 'min' => 1, 'max' => 43200], $in['minutes'] ?? 60);
            $until = date('Y-m-d H:i:s', time() + $minutes * 60);
            $pdo->prepare('UPDATE users SET chat_muted_until=? WHERE id=?')->execute([$until, $id]);
            create_notification($pdo, $id, 'chat_mute', 'Чат временно отключён', ($reason !== '' ? $reason . '. ' : '') . 'До ' . date('d.m.Y H:i', strtotime($until)) . '.', '/lobby.php');
            return ['message' => $name . ': чат закрыт до ' . date('d.m H:i', strtotime($until)) . '.'];
        }
        case 'player_unmute':
            $pdo->prepare('UPDATE users SET chat_muted_until=NULL WHERE id=?')->execute([$id]);
            return ['message' => $name . ' снова может писать в чат.'];
        case 'player_warn':
            if ($reason === '') throw new RuntimeException('Напишите, за что предупреждение.');
            $pdo->prepare('UPDATE users SET chat_warning_count=chat_warning_count+1 WHERE id=?')->execute([$id]);
            create_notification($pdo, $id, 'chat_warning', 'Предупреждение модератора', $reason, '/lobby.php');
            return ['message' => 'Предупреждение отправлено: ' . $name . '.'];
        case 'player_message':
            if ($reason === '') throw new RuntimeException('Напишите сообщение.');
            create_notification($pdo, $id, 'admin_message', 'Сообщение от клуба', $reason, '/lobby.php');
            return ['message' => 'Отправлено: ' . $name . '.'];
    }
    throw new RuntimeException('Неизвестное действие.');
}

/* ───────────── Действия ───────────── */

const CADMIN_ACTIONS = ['gif_upload', 'catalog_save', 'catalog_delete', 'catalog_toggle', 'catalog_sort', 'settings_save', 'season_reset', 'room_cancel', 'chat_delete', 'chat_clear_user',
    'player_balance', 'player_ban', 'player_unban', 'player_mute', 'player_unmute', 'player_warn', 'player_message'];

function cadmin_action(PDO $pdo, string $action, array $in): array
{
    if (!in_array($action, CADMIN_ACTIONS, true)) throw new RuntimeException('Неизвестное действие.');
    if ($action === 'gif_upload') return cadmin_gif_upload($in);
    // Закрытие сезона ведёт свою транзакцию
    if ($action === 'season_reset') {
        if (setting('season_enabled', '0') !== '1') throw new RuntimeException('Сначала включите сезоны.');
        process_season_rollover(true);
        return ['message' => 'Сезон закончен, рейтинг сброшен, начался новый.'];
    }
    $pdo->beginTransaction();
    try {
        $result = match (true) {
            $action === 'catalog_save' => cadmin_catalog_save($pdo, $in),
            $action === 'catalog_delete' => cadmin_catalog_delete($pdo, $in),
            $action === 'catalog_toggle' => cadmin_catalog_toggle($pdo, $in),
            $action === 'catalog_sort' => cadmin_catalog_sort($pdo, $in),
            $action === 'settings_save' => cadmin_settings_save($pdo, $in),
            $action === 'room_cancel' => cadmin_room_cancel($pdo, (int)($in['id'] ?? 0)),
            $action === 'chat_delete' => cadmin_chat_delete($pdo, 'id', (int)($in['id'] ?? 0)),
            $action === 'chat_clear_user' => cadmin_chat_delete($pdo, 'user_id', (int)($in['id'] ?? 0)),
            default => cadmin_player_action($pdo, $action, $in),
        };
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

function cadmin_chat_delete(PDO $pdo, string $column, int $id): array
{
    $stmt = $pdo->prepare("DELETE FROM chat_messages WHERE channel='lobby' AND " . ($column === 'id' ? 'id' : 'user_id') . '=?');
    $stmt->execute([$id]);
    if ($stmt->rowCount() < 1) throw new RuntimeException('Сообщений уже нет.');
    return ['message' => $column === 'id' ? 'Сообщение удалено.' : 'Удалено сообщений: ' . $stmt->rowCount() . '.'];
}
