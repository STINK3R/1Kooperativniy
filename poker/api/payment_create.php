<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$packageId = (int)($data['package_id'] ?? 0);
$provider = strtolower(trim((string)($data['provider'] ?? '')));
$enabled = payment_enabled_providers();
if (!in_array($provider, $enabled, true)) {
    json_response(['ok' => false, 'error' => 'Выбранный способ оплаты отключён или не настроен.'], 422);
}

$stmt = db()->prepare('SELECT * FROM payment_packages WHERE id = ? AND is_active = 1 LIMIT 1');
$stmt->execute([$packageId]);
$package = $stmt->fetch();
if (!$package) json_response(['ok' => false, 'error' => 'Пакет не найден.'], 404);

$baseAmount = (int)$package['dice_amount'];
$totalAmount = (int)round($baseAmount * (1 + (int)$package['bonus_percent'] / 100));
$orderNo = payment_order_no();
$pdo = db();

try {
    // Сначала фиксируем заказ в базе. Сетевой запрос к провайдеру выполняется уже без блокировки транзакции.
    $stmt = $pdo->prepare("INSERT INTO payment_orders (order_no,user_id,package_id,amount_rub,dice_amount,provider,status) VALUES (?,?,?,?,?,?,'pending')");
    $stmt->execute([$orderNo,(int)$user['id'],$packageId,$package['price_rub'],$totalAmount,$provider]);
    $orderId = (int)$pdo->lastInsertId();
    $order = [
        'id' => $orderId,
        'order_no' => $orderNo,
        'user_id' => (int)$user['id'],
        'amount_rub' => $package['price_rub'],
        'dice_amount' => $totalAmount,
        'email' => (string)$user['email'],
    ];

    if ($provider === 'manual') {
        json_response(['ok' => true, 'order_no' => $orderNo, 'message' => 'Заявка создана. Сообщите номер заказа администратору.']);
    }

    if (in_array($provider, ['yookassa','bank_card','sbp_qr'], true)) {
        $result = create_yookassa_payment($order, $package, $user, $provider);
        $pdo->prepare('UPDATE payment_orders SET provider_payment_id=?, provider_payload=? WHERE id=?')
            ->execute([$result['external_id'], json_encode($result['payload'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $orderId]);
        json_response(['ok' => true, 'order_no' => $orderNo, 'redirect_url' => $result['redirect_url']]);
    }

    if ($provider === 'yoomoney') {
        $form = yoomoney_payment_form($order, $package);
        $pdo->prepare('UPDATE payment_orders SET provider_payload=? WHERE id=?')->execute([json_encode(['form'=>$form], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),$orderId]);
        json_response(['ok'=>true,'order_no'=>$orderNo,'form_action'=>$form['action'],'form_fields'=>$form['fields']]);
    }

    if ($provider === 'lava') {
        $result = create_lava_payment($order, $package);
        $pdo->prepare('UPDATE payment_orders SET provider_payment_id=?, provider_payload=? WHERE id=?')->execute([$result['external_id'],json_encode($result['payload'],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),$orderId]);
        json_response(['ok'=>true,'order_no'=>$orderNo,'redirect_url'=>$result['redirect_url']]);
    }

    if ($provider === 'robokassa') {
        $form = robokassa_payment_form($order, $package);
        $pdo->prepare('UPDATE payment_orders SET provider_payload=? WHERE id=?')->execute([json_encode(['form'=>$form],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),$orderId]);
        json_response(['ok'=>true,'order_no'=>$orderNo,'form_action'=>$form['action'],'form_fields'=>$form['fields']]);
    }

    if ($provider === 'webmoney') {
        $form = webmoney_payment_form($order, $package);
        $pdo->prepare('UPDATE payment_orders SET provider_payload=? WHERE id=?')
            ->execute([json_encode(['form' => $form], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $orderId]);
        json_response(['ok' => true, 'order_no' => $orderNo, 'form_action' => $form['action'], 'form_fields' => $form['fields']]);
    }

    throw new RuntimeException('Неизвестный платёжный провайдер.');
} catch (Throwable $e) {
    if (isset($orderId) && $orderId > 0) {
        try {
            $pdo->prepare("UPDATE payment_orders SET status='failed', provider_payload=? WHERE id=? AND status<>'paid'")
                ->execute([json_encode(['error' => $e->getMessage()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $orderId]);
        } catch (Throwable $ignored) {}
    }
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
