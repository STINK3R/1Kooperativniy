<?php
declare(strict_types=1);

/**
 * Внутренний мост для админки Кооператива.
 *
 * Бэкенд Кооператива вызывает этот скрипт напрямую через FastCGI (poker:9000),
 * минуя nginx; снаружи путь /poker/internal/ закрыт. Запрос подписан общим
 * секретом SERVER_SECRET: HMAC-SHA256 от «poker-admin:время.тело», окно ±60 секунд.
 */

define('POKER_INTERNAL_API', true);
require __DIR__ . '/../includes/bootstrap.php';
require_once __DIR__ . '/../includes/tournament_admin.php';
require_once __DIR__ . '/../includes/hero_admin.php';
require_once __DIR__ . '/../includes/club_admin.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function internal_reply(int $code, array $data): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Выдача монет, паков и карт приходит с номером запроса. Связь может оборваться
 * уже после выдачи: повтор с тем же номером ничего не выдаст второй раз.
 */
function internal_once(PDO $pdo, array $in, callable $do): array
{
    $id = (string)($in['request_id'] ?? '');
    if (!preg_match('/^[a-zA-Z0-9-]{16,64}$/', $id)) throw new RuntimeException('Обновите страницу админки и повторите.');
    $pdo->exec('CREATE TABLE IF NOT EXISTS admin_requests (
        request_id VARCHAR(64) NOT NULL PRIMARY KEY,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_admin_requests_at (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    $pdo->exec('DELETE FROM admin_requests WHERE created_at < NOW() - INTERVAL 30 DAY');
    $claim = $pdo->prepare('INSERT IGNORE INTO admin_requests (request_id) VALUES (?)');
    $claim->execute([$id]);
    if ($claim->rowCount() === 0) return ['message' => 'Уже выполнено с первого раза, повторно не начислено.', 'repeated' => true];
    try {
        return $do();
    } catch (Throwable $e) {
        // Ничего не выдано: тот же запрос можно отправить снова
        if ($pdo->inTransaction()) $pdo->rollBack();
        $pdo->prepare('DELETE FROM admin_requests WHERE request_id=?')->execute([$id]);
        throw $e;
    }
}

$secret = (string)(app_config()['sso']['secret'] ?? '');
$body = (string)file_get_contents('php://input');
$ts = (int)($_SERVER['HTTP_X_COOP_TIMESTAMP'] ?? 0);
$sig = strtolower((string)($_SERVER['HTTP_X_COOP_SIGNATURE'] ?? ''));
if (strlen($secret) < 16 || $ts <= 0 || abs(time() - $ts) > 60
    || !hash_equals(hash_hmac('sha256', 'poker-admin:' . $ts . '.' . $body, $secret), $sig)) {
    internal_reply(403, ['error' => 'Доступ запрещён']);
}

$req = json_decode($body, true);
if (!is_array($req)) internal_reply(400, ['error' => 'Неверный запрос']);
$op = (string)($req['op'] ?? '');
$in = is_array($req['data'] ?? null) ? $req['data'] : [];
$admin = mb_substr(trim((string)($req['admin'] ?? 'Администратор')), 0, 80) ?: 'Администратор';
$pdo = db();

try {
    // Перед чтением состояния — шаг движка, чтобы админ видел актуальные статусы
    if (in_array($op, ['list', 'detail'], true)) {
        try { tournaments_tick(); } catch (Throwable $ignored) {}
    }
    switch ($op) {
        case 'list':
            internal_reply(200, tadmin_list($pdo));
        case 'detail':
            internal_reply(200, tadmin_detail($pdo, (int)($in['id'] ?? 0)));
        case 'claims':
            internal_reply(200, tadmin_claims($pdo, (string)($in['status'] ?? '')));
        // Призы участника для вкладки «Бонусы» в RefSale: кооператив знает только своего участника
        case 'user_bonuses': {
            $coopId = (int)($in['coop_user_id'] ?? 0);
            $stmt = $pdo->prepare('SELECT id FROM users WHERE coop_user_id=? AND coop_user_id>0 LIMIT 1');
            $stmt->execute([$coopId]);
            $pokerId = (int)$stmt->fetchColumn();
            internal_reply(200, $pokerId > 0 ? tournament_user_bonuses($pdo, $pokerId) + ['player' => true] : ['items' => [], 'packs' => [], 'player' => false, 'server_time' => date(DATE_ATOM)]);
        }
        // Доступ участника решает кооператив: блокировка там сразу закрывает и игру.
        // Снимаем только свою блокировку — бан, выданный в самой игре, остаётся.
        case 'member_access': {
            $coopId = (int)($in['coop_user_id'] ?? 0);
            if ($coopId <= 0) throw new RuntimeException('Участник не указан.');
            $marker = 'Доступ закрыт в кооперативе';
            if (!empty($in['blocked'])) {
                $stmt = $pdo->prepare('UPDATE users SET is_banned=1,ban_reason=?,banned_at=NOW() WHERE coop_user_id=? AND is_banned=0');
                $stmt->execute([$marker, $coopId]);
            } else {
                $stmt = $pdo->prepare("UPDATE users SET is_banned=0,ban_reason='',banned_at=NULL WHERE coop_user_id=? AND is_banned=1 AND ban_reason=?");
                $stmt->execute([$coopId, $marker]);
            }
            if ($stmt->rowCount() > 0) {
                error_log('[poker internal] member ' . $coopId . (!empty($in['blocked']) ? ' blocked by ' : ' unblocked by ') . $admin);
                if (!empty($in['blocked'])) { try { banned_players_sweep($pdo); } catch (Throwable $e) { error_log('ban sweep: ' . $e->getMessage()); } }
            }
            internal_reply(200, ['ok' => true, 'changed' => $stmt->rowCount() > 0]);
        }
        case 'save':
        case 'action':
            $pdo->beginTransaction();
            $result = $op === 'save' ? tadmin_save($pdo, $in, $admin) : tadmin_action($pdo, (string)($in['action'] ?? ''), $in, $admin);
            $pdo->commit();
            internal_reply(200, ['ok' => true] + $result);
        // Карточки героев: свои транзакции внутри действий
        case 'hero_overview':
            internal_reply(200, hadmin_overview($pdo));
        case 'hero_player':
            internal_reply(200, hadmin_player($pdo, (string)($in['user'] ?? '')));
        case 'hero_action':
            $action = (string)($in['action'] ?? '');
            $run = static fn(): array => hadmin_action($pdo, $action, $in);
            $result = in_array($action, ['give_pack', 'give_card'], true) ? internal_once($pdo, $in, $run) : $run();
            error_log('[poker internal] hero ' . $action . ' by ' . $admin . ': ' . ($result['message'] ?? ''));
            internal_reply(200, ['ok' => true] + $result);
        // Клуб: сводка, игроки, столы, чат, каталоги, настройки
        case 'club_overview':
            internal_reply(200, cadmin_overview($pdo));
        case 'club_catalog':
            internal_reply(200, cadmin_catalog($pdo, (string)($in['entity'] ?? '')));
        case 'club_settings':
            internal_reply(200, cadmin_settings($pdo));
        case 'club_rooms':
            internal_reply(200, cadmin_rooms($pdo, (string)($in['status'] ?? '')));
        case 'club_chat':
            internal_reply(200, cadmin_chat($pdo));
        case 'club_players':
            internal_reply(200, cadmin_players($pdo, $in));
        case 'club_player':
            internal_reply(200, cadmin_player($pdo, (int)($in['id'] ?? 0)));
        case 'club_action':
            $action = (string)($in['action'] ?? '');
            $run = static fn(): array => cadmin_action($pdo, $action, $in);
            $result = $action === 'player_balance' ? internal_once($pdo, $in, $run) : $run();
            error_log('[poker internal] club ' . $action . ' by ' . $admin . ': ' . $result['message']);
            internal_reply(200, ['ok' => true] + $result);
    }
    internal_reply(400, ['error' => 'Неизвестная операция']);
} catch (RuntimeException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    internal_reply(422, ['error' => $e->getMessage()]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('[poker internal] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    internal_reply(500, ['error' => 'Ошибка сервера игры']);
}
