<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
$pdo = db();
try { tournaments_tick(); } catch (Throwable $ignored) {}
sync_user_notifications((int)$user['id']);
mark_notifications_read((int)$user['id'], ['tournament_soon', 'tournament_live', 'tournament_cancel']);
$uid = (int)$user['id'];

$tabs = [
    'soon' => ['Скоро', "SELECT * FROM tournaments WHERE format='cup' AND status IN ('announced','registration','checkin') ORDER BY starts_at LIMIT 30"],
    'live' => ['Идут', "SELECT * FROM tournaments WHERE status='running' ORDER BY started_at DESC LIMIT 30"],
    'mine' => ['Мои', "SELECT t.* FROM tournaments t JOIN tournament_entries e ON e.tournament_id=t.id AND e.user_id=$uid WHERE e.status NOT IN ('withdrawn','refunded','no_checkin') ORDER BY FIELD(t.status,'running','checkin','registration','announced','finished','cancelled'), t.starts_at DESC LIMIT 30"],
    'archive' => ['Архив', "SELECT * FROM tournaments WHERE status='finished' OR (status='cancelled' AND format='cup' AND bracket_size>0) ORDER BY COALESCE(finished_at,starts_at) DESC LIMIT 30"],
];
$counts = [];
foreach ($tabs as $key => [$label, $sql]) $counts[$key] = count($pdo->query($sql)->fetchAll(PDO::FETCH_COLUMN));
$tab = (string)($_GET['tab'] ?? '');
if (!isset($tabs[$tab])) $tab = $counts['mine'] > 0 && $pdo->query("SELECT COUNT(*) FROM tournament_entries e JOIN tournaments t ON t.id=e.tournament_id WHERE e.user_id=$uid AND t.status IN ('registration','checkin','running') AND e.status IN ('registered','checked_in','playing')")->fetchColumn() > 0 ? 'mine' : ($counts['soon'] > 0 || $counts['live'] === 0 ? 'soon' : 'live');
$cards = array_map(static fn(array $t): array => tournament_card($pdo, $t, $user), $pdo->query($tabs[$tab][1])->fetchAll());

// Быстрые турниры: открытые очереди и набранные, где я участвую
$sitgo = array_map(static fn(array $t): array => tournament_card($pdo, $t, $user),
    $pdo->query("SELECT t.* FROM tournaments t WHERE t.format='sitgo' AND (t.status='registration' OR (t.status='checkin' AND EXISTS (SELECT 1 FROM tournament_entries e WHERE e.tournament_id=t.id AND e.user_id=$uid AND e.status='checked_in'))) ORDER BY t.max_players, t.id LIMIT 6")->fetchAll());
$readyMatch = tournament_ready_match_for_user($pdo, $uid);
$waitingPrizes = tournament_claims_waiting($pdo, $uid);

render_header('Турниры', 'tournaments');
$fmt = static fn(int $n): string => number_format($n, 0, ',', ' ');

const TN_PIN = '<svg class="game-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
/** Особые призы на карточке: первая вещь — крупно, остальное — короткими метками. */
$gift = static function (array $c): string {
    $special = $c['special'];
    if (!$special) return '';
    $items = array_values(array_filter($special, static fn(array $r): bool => $r['kind'] === 'item'));
    $main = $items[0] ?? null;
    $rest = array_values(array_filter($special, static fn(array $r): bool => $r !== $main));
    $html = '';
    if ($main) {
        $region = tournament_region_phrase((string)$c['t']['prize_region']);
        $html .= '<div class="tn-gift"><span class="tn-gift-img">' . ($main['image'] ? '<img src="' . e($main['image']) . '" alt="" loading="lazy">' : game_icon('gift')) . '</span>'
            . '<span class="tn-gift-text"><small>' . e($main['place']) . ($main['each'] ? ', каждому' : '') . '</small><b>' . e($main['title']) . '</b>'
            . ($region !== '' ? '<span class="tn-gift-region">' . TN_PIN . e($region) . '</span>' : '')
            . '<span class="tn-gift-valid">' . game_icon('history') . e($main['validity']) . '</span></span></div>';
    }
    if ($rest) {
        $html .= '<div class="tn-gift-chips">';
        foreach (array_slice($rest, 0, 3) as $r) $html .= '<span class="tn-chip is-' . e($r['kind']) . '" title="' . e(mb_strtoupper(mb_substr($r['validity'], 0, 1)) . mb_substr($r['validity'], 1)) . '">' . e($r['place']) . ': ' . e($r['title']) . ' · ' . (int)$r['days'] . ' дн.</span>';
        if (count($rest) > 3) $html .= '<span class="tn-chip">ещё ' . (count($rest) - 3) . '</span>';
        $html .= '</div>';
    }
    return $html;
};
/** Атрибуты кнопки записи: для вещевого приза — подтверждение региона перед записью. */
$regAttrs = static function (array $c): string {
    if (!$c['needs_region']) return '';
    $item = null;
    foreach ($c['special'] as $r) if ($r['kind'] === 'item') { $item = $r; break; }
    return ' data-t-region="' . e((string)$c['t']['prize_region']) . '" data-t-prize="' . e((string)($item['title'] ?? '')) . '" data-t-prize-img="' . e((string)($item['image'] ?? '')) . '" data-t-prize-valid="' . e((string)($item['validity'] ?? '')) . '"';
};
?>
<div data-tournaments-page>
<header class="cl-head">
    <div>
        <h1>Турниры</h1>
        <p class="cl-head-desc">Сетка на выбывание, матчи 1 на 1. Призы начисляются сразу, как только место определено.</p>
    </div>
</header>

<?php if ($readyMatch): ?>
<a class="tn-callout <?= $readyMatch['status'] === 'ready' ? 'is-ready' : '' ?>" href="<?= e($readyMatch['url']) ?>">
    <span class="tn-callout-icon"><?= game_icon('table') ?></span>
    <span class="tn-callout-text"><b><?= $readyMatch['status'] === 'ready' ? 'Ваш матч готов' : 'Ваш матч идёт' ?></b><small><?= e($readyMatch['stage']) ?> против <?= e($readyMatch['rival']['name']) ?> · <?= e($readyMatch['title']) ?></small></span>
    <span class="cl-btn is-primary is-sm">К столу</span>
</a>
<?php endif; ?>

<?php foreach ($waitingPrizes as $w): ?>
<a class="tn-callout is-prize" href="<?= e(app_url('/tournament.php?id=' . (int)$w['tournament_id'] . '#prize')) ?>">
    <span class="tn-callout-icon"><?php if (tournament_prize_image_valid((string)($w['prize_image'] ?? ''))): ?><img src="<?= e(tournament_prize_image_url($w['prize_image'])) ?>" alt=""><?php else: ?><?= game_icon('gift') ?><?php endif; ?></span>
    <span class="tn-callout-text"><b>Вы выиграли «<?= e((string)$w['prize_title']) ?>»</b><small><?php if (!empty($w['expires_at'])): ?>Укажите адрес до <?= e(tournament_date_label((string)$w['expires_at'])) ?> · <?= e(tournament_left_label((string)$w['expires_at'])) ?><?php else: ?>Укажите, куда <?= $w['region'] === 'moscow' ? 'привезти' : 'доставить' ?> приз · <?= e((string)$w['tournament_title']) ?><?php endif; ?></small></span>
    <span class="cl-btn is-primary is-sm">Указать</span>
</a>
<?php endforeach; ?>

<?php
// Записан на турнир или ждёт приз — предложим уведомления на телефон
$playsNow = $readyMatch || $waitingPrizes;
if (!$playsNow) {
    $stmt = db()->prepare("SELECT 1 FROM tournament_entries te JOIN tournaments t ON t.id=te.tournament_id
        WHERE te.user_id=? AND te.status IN ('registered','checked_in','playing') AND t.status IN ('registration','checkin','running') LIMIT 1");
    $stmt->execute([(int)$user['id']]);
    $playsNow = (bool)$stmt->fetchColumn();
}
if ($playsNow) echo push_optin_html('Уведомления о турнире', 'Пришлём на телефон, когда пора отметиться, когда готов ваш матч и когда выигран приз.');
?>

<?php if ($sitgo): ?>
<section class="tn-quick" aria-label="Быстрые турниры">
    <div class="cl-section-title"><h2>Быстрые турниры <small>старт, как только соберутся все</small></h2></div>
    <div class="tn-quick-row">
    <?php foreach ($sitgo as $c): $t = $c['t']; $max = (int)$t['max_players']; $mine = in_array($c['entry']['status'] ?? '', ['registered', 'checked_in'], true); ?>
        <article class="tn-quick-card<?= $mine ? ' is-mine' : '' ?>" style="--accent:<?= e(safe_nickname_color((string)$t['accent_color'])) ?>">
            <a class="tn-quick-head" href="<?= e(app_url('/tournament.php?id=' . (int)$t['id'])) ?>">
                <b><?= e((string)$t['title']) ?></b>
                <span class="tn-pool"><?= game_icon('coins') ?><?= $fmt($c['pool']) ?></span>
            </a>
            <div class="tn-seats" aria-label="<?= (int)$c['taken'] ?> из <?= $max ?> мест">
                <?php for ($i = 0; $i < $max; $i++): ?><i class="<?= $i < $c['taken'] ? 'is-on' : '' ?>"></i><?php endfor; ?>
            </div>
            <?php if ($c['special']): ?><div class="tn-gift-chips"><?php foreach (array_slice($c['special'], 0, 2) as $r): ?><span class="tn-chip is-<?= e($r['kind']) ?>"><?= e($r['place']) ?>: <?= e($r['title']) ?> · <?= (int)$r['days'] ?> дн.</span><?php endforeach; ?></div><?php endif; ?>
            <small class="cl-muted"><?php if ($t['status'] === 'checkin'): ?>Все на месте · старт через минуту<?php else: ?><?= (int)$c['taken'] ?> из <?= $max ?> · ждём ещё <?= max(0, $max - (int)$c['taken']) ?><?php endif; ?></small>
            <?php if ($c['button']['kind'] === 'register'): ?>
                <button class="cl-btn is-primary is-block" type="button" data-t-action="register" data-t-id="<?= (int)$t['id'] ?>"<?= $regAttrs($c) ?>><?= e($c['button']['label']) ?></button>
            <?php elseif ($c['can_leave']): ?>
                <button class="cl-btn is-block" type="button" data-t-action="unregister" data-t-id="<?= (int)$t['id'] ?>" data-t-confirm="Выйти из очереди? Взнос вернётся.">Вы в очереди · выйти</button>
            <?php else: ?>
                <a class="cl-btn is-block" href="<?= e(app_url('/tournament.php?id=' . (int)$t['id'])) ?>"><?= e($c['button']['label']) ?></a>
            <?php endif; ?>
        </article>
    <?php endforeach; ?>
    </div>
</section>
<?php endif; ?>

<nav class="cl-tabs tn-tabs" aria-label="Турниры">
    <?php foreach ($tabs as $key => [$label]): ?>
        <a class="<?= $tab === $key ? 'is-active' : '' ?>" href="<?= e(app_url('/tournaments.php?tab=' . $key)) ?>"<?= $tab === $key ? ' aria-current="page"' : '' ?>><?= e($label) ?><?php if ($counts[$key] > 0): ?> <small><?= $counts[$key] ?></small><?php endif; ?></a>
    <?php endforeach; ?>
</nav>

<?php if (!$cards): ?>
    <div class="cl-card"><div class="cl-empty"><?= game_icon('trophy') ?>
        <b><?= ['soon' => 'Ближайших Кубков пока нет', 'live' => 'Сейчас ничего не идёт', 'mine' => 'Вы ещё не играли в турнирах', 'archive' => 'Архив пуст'][$tab] ?></b>
        <small><?= $tab === 'soon' ? 'Анонс нового Кубка придёт уведомлением. А пока — быстрый турнир выше.' : 'Загляните во вкладку «Скоро».' ?></small></div></div>
<?php else: ?>
<div class="tn-grid">
<?php foreach ($cards as $c): $t = $c['t']; $status = (string)$t['status']; $kind = $c['button']['kind']; $url = app_url('/tournament.php?id=' . (int)$t['id']); ?>
    <article class="tn-card is-<?= e($status) ?>" style="--accent:<?= e(safe_nickname_color((string)$t['accent_color'])) ?>">
        <a class="tn-card-head" href="<?= e($url) ?>">
            <span class="tn-card-badge"><?= game_icon('trophy') ?></span>
            <span class="tn-card-title"><b><?= e((string)$t['title']) ?></b><small><?= e(tournament_format_label((string)$t['format'])) ?> · <?= e($c['when']) ?></small></span>
            <?php if ($status === 'running'): ?><span class="cl-tag is-live">LIVE</span>
            <?php elseif ($status === 'checkin'): ?><span class="cl-tag is-gold">Отметка</span>
            <?php elseif ($status === 'cancelled'): ?><span class="cl-tag is-red">Отменён</span><?php endif; ?>
        </a>
        <?php if ((string)$t['description'] !== ''): ?><p class="tn-card-desc"><?= e((string)$t['description']) ?></p><?php endif; ?>
        <?= $gift($c) ?>
        <?php if ($c['pool'] > 0 || !$c['special']): ?>
        <div class="tn-card-pool">
            <small><?= $status === 'finished' ? 'Разыграно' : 'Призовой фонд' ?></small>
            <b><?= game_icon('coins') ?><?= $fmt($c['pool']) ?></b>
            <?php if ((int)$t['reward_dice'] > 0): ?><span class="tn-dice">+<?= (int)$t['reward_dice'] ?> костей</span><?php endif; ?>
        </div>
        <?php elseif ((int)$t['reward_dice'] > 0): ?><div class="tn-card-pool"><span class="tn-dice">+<?= (int)$t['reward_dice'] ?> костей чемпиону</span></div><?php endif; ?>
        <?php if ($c['champion']): ?><div class="tn-card-champ"><?= game_icon('crown') ?> Чемпион: <b><?= e($c['champion']) ?></b></div><?php endif; ?>
        <div class="tn-card-stats">
            <span><small>Места</small><b><?= (int)($status === 'finished' ? $t['players_count'] : $c['taken']) ?> / <?= (int)$t['max_players'] ?></b></span>
            <span><small>Взнос</small><b><?= (int)$t['entry_fee'] > 0 ? $fmt((int)$t['entry_fee']) : 'бесплатно' ?></b></span>
            <?php if ($c['countdown']): ?><span><small>До старта</small><b data-countdown="<?= e(date(DATE_ATOM, $c['starts_ts'])) ?>">…</b></span>
            <?php else: ?><span><small>Матч</small><b><?= (int)$t['match_rounds'] ?> раундов</b></span><?php endif; ?>
        </div>
        <div class="tn-card-actions">
            <?php if ($kind === 'register'): ?>
                <button class="cl-btn is-primary is-block" type="button" data-t-action="register" data-t-id="<?= (int)$t['id'] ?>"<?= $regAttrs($c) ?>><?= e($c['button']['label']) ?></button>
            <?php elseif ($kind === 'checkin'): ?>
                <button class="cl-btn is-primary is-block" type="button" data-t-action="checkin" data-t-id="<?= (int)$t['id'] ?>">Отметиться</button>
            <?php elseif ($kind === 'registered'): ?>
                <span class="cl-btn is-block is-done"><?= e($c['button']['label']) ?></span>
            <?php elseif ($kind === 'in'): ?>
                <a class="cl-btn is-primary is-block" href="<?= e($url) ?>">Вы в турнире</a>
            <?php elseif (in_array($kind, ['full', 'rating', 'soon'], true)): ?>
                <span class="cl-btn is-block" aria-disabled="true"><?= e($c['button']['label']) ?></span>
            <?php else: ?>
                <a class="cl-btn is-block" href="<?= e($url) ?>"><?= e($c['button']['label']) ?></a>
            <?php endif; ?>
            <?php if ($c['can_leave']): ?><button class="cl-btn is-ghost is-sm" type="button" data-t-action="unregister" data-t-id="<?= (int)$t['id'] ?>" data-t-confirm="Отменить запись? Взнос вернётся полностью.">Отменить запись</button><?php endif; ?>
        </div>
    </article>
<?php endforeach; ?>
</div>
<?php endif; ?>
</div>
<script src="<?= e(app_url('/assets/js/tournaments.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
