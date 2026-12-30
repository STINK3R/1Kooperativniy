<?php
declare(strict_types=1);

function absolute_app_url(string $path = ''): string
{
    $url = app_url($path);
    if (preg_match('#^https?://#i', $url)) return $url;
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host = (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
    return $scheme . '://' . $host . '/' . ltrim($url, '/');
}

function payment_enabled_providers(): array
{
    $providers = [];
    if ((string)setting('payment_yoomoney_enabled', '0') === '1') $providers[] = 'yoomoney';
    if ((string)setting('payment_yookassa_enabled', '0') === '1') $providers[] = 'yookassa';
    if ((string)setting('payment_cards_enabled', '0') === '1') $providers[] = 'bank_card';
    if ((string)setting('payment_lava_enabled', '0') === '1') $providers[] = 'lava';
    if ((string)setting('payment_robokassa_enabled', '0') === '1') $providers[] = 'robokassa';
    if ((string)setting('payment_sbp_enabled', '0') === '1') $providers[] = 'sbp_qr';
    if ((string)setting('payment_webmoney_enabled', '0') === '1') $providers[] = 'webmoney';
    if ((string)setting('payment_provider', 'disabled') === 'manual') $providers[] = 'manual';
    return $providers;
}

function payment_provider_label(string $provider): string
{
    $labels = [
        'yoomoney' => 'ЮMoney',
        'yookassa' => 'ЮKassa',
        'bank_card' => 'Банковская карта',
        'lava' => 'Lava',
        'robokassa' => 'Robokassa',
        'sbp_qr' => 'QR-код СБП',
        'webmoney' => 'WebMoney',
        'manual' => 'Ручная обработка',
    ];
    return $labels[$provider] ?? $provider;
}

function payment_provider_mark(string $provider): string
{
    $marks = ['yoomoney'=>'ЮM','yookassa'=>'ЮK','bank_card'=>'CARD','lava'=>'LAVA','robokassa'=>'ROBO','sbp_qr'=>'QR','webmoney'=>'WM','manual'=>'✓'];
    return $marks[$provider] ?? '₽';
}

function payment_order_no(): string
{
    return 'PW' . date('ymd') . strtoupper(bin2hex(random_bytes(4)));
}

function payment_curl_json(string $method, string $url, array $payload = [], array $headers = [], string $username = '', string $password = ''): array
{
    if (!function_exists('curl_init')) throw new RuntimeException('На сервере отсутствует расширение cURL.');
    $json = $payload ? json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) : '';
    $baseHeaders = ['Accept: application/json', 'Content-Type: application/json'];
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => strtoupper($method),
        CURLOPT_HTTPHEADER => array_merge($baseHeaders, $headers),
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 25,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
    ]);
    if ($username !== '') curl_setopt($ch, CURLOPT_USERPWD, $username . ':' . $password);
    if (strtoupper($method) !== 'GET') curl_setopt($ch, CURLOPT_POSTFIELDS, $json);
    $raw = curl_exec($ch);
    $error = curl_error($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($raw === false || $error !== '') throw new RuntimeException('Ошибка соединения с платёжным провайдером: ' . $error);
    $data = json_decode((string)$raw, true);
    if (!is_array($data)) throw new RuntimeException('Платёжный провайдер вернул неверный JSON-ответ.');
    if ($status < 200 || $status >= 300) {
        $description = (string)($data['description'] ?? $data['message'] ?? $data['error'] ?? $data['code'] ?? ('HTTP ' . $status));
        throw new RuntimeException('Платёж не создан: ' . $description);
    }
    return $data;
}

function create_yookassa_payment(array $order, array $package, array $user, string $mode = 'yookassa'): array
{
    $shopId = trim((string)setting('payment_yookassa_shop_id', ''));
    $secret = trim((string)setting('payment_yookassa_secret_key', ''));
    if ($shopId === '' || $secret === '') throw new RuntimeException('ЮKassa не настроена администратором.');

    $payload = [
        'amount' => ['value' => number_format((float)$order['amount_rub'], 2, '.', ''), 'currency' => 'RUB'],
        'capture' => true,
        'confirmation' => ['type' => 'redirect', 'return_url' => absolute_app_url('/payment/success.php?order=' . rawurlencode((string)$order['order_no']))],
        'description' => mb_substr('Poker Wars — ' . (string)$package['title'] . ', заказ ' . (string)$order['order_no'], 0, 128),
        'metadata' => ['order_id' => (string)$order['id'], 'order_no' => (string)$order['order_no'], 'user_id' => (string)$order['user_id'], 'provider' => $mode],
    ];
    if ($mode === 'bank_card') $payload['payment_method_data'] = ['type' => 'bank_card'];
    if ($mode === 'sbp_qr') $payload['payment_method_data'] = ['type' => 'sbp'];

    if ((string)setting('payment_yookassa_receipt_enabled', '0') === '1') {
        $vatCode = setting_int('payment_yookassa_vat_code', 1, 1, 6);
        $payload['receipt'] = [
            'customer' => ['email' => (string)$user['email']],
            'items' => [[
                'description' => mb_substr('Игровая валюта Poker Wars: ' . (int)$order['dice_amount'] . ' костей', 0, 128),
                'quantity' => '1.00',
                'amount' => ['value' => number_format((float)$order['amount_rub'], 2, '.', ''), 'currency' => 'RUB'],
                'vat_code' => $vatCode,
                'payment_mode' => 'full_payment',
                'payment_subject' => 'service',
            ]],
        ];
    }

    $idempotence = hash('sha256', (string)$order['order_no'] . '|' . $mode . '|' . (string)$order['id']);
    $data = payment_curl_json('POST', 'https://api.yookassa.ru/v3/payments', $payload, ['Idempotence-Key: ' . $idempotence], $shopId, $secret);
    $url = (string)($data['confirmation']['confirmation_url'] ?? '');
    if ($url === '') throw new RuntimeException('ЮKassa не вернула ссылку подтверждения.');
    return ['external_id' => (string)($data['id'] ?? ''), 'redirect_url' => $url, 'payload' => $data];
}

function yookassa_payment_info(string $paymentId): array
{
    $shopId = trim((string)setting('payment_yookassa_shop_id', ''));
    $secret = trim((string)setting('payment_yookassa_secret_key', ''));
    return payment_curl_json('GET', 'https://api.yookassa.ru/v3/payments/' . rawurlencode($paymentId), [], [], $shopId, $secret);
}

function yoomoney_payment_form(array $order, array $package): array
{
    $wallet = trim((string)setting('payment_yoomoney_wallet', ''));
    if (!preg_match('/^[0-9]{11,20}$/', $wallet)) throw new RuntimeException('ЮMoney не настроен: укажите номер кошелька.');
    return [
        'action' => 'https://yoomoney.ru/quickpay/confirm',
        'fields' => [
            'receiver' => $wallet,
            'quickpay-form' => 'button',
            'paymentType' => 'PC',
            'sum' => number_format((float)$order['amount_rub'], 2, '.', ''),
            'label' => (string)$order['order_no'],
            'targets' => mb_substr('Poker Wars — ' . (string)$package['title'], 0, 150),
            'successURL' => absolute_app_url('/payment/success.php?order=' . rawurlencode((string)$order['order_no'])),
        ],
    ];
}

function yoomoney_notification_signature(array $data): string
{
    $secret = (string)setting('payment_yoomoney_secret', '');
    unset($data['sign']);
    ksort($data, SORT_STRING);
    $pairs = [];
    foreach ($data as $key => $value) $pairs[] = rawurlencode((string)$key) . '=' . rawurlencode((string)$value);
    return hash_hmac('sha256', implode('&', $pairs), $secret);
}

function create_lava_payment(array $order, array $package): array
{
    $shopId = trim((string)setting('payment_lava_shop_id', ''));
    $secret = trim((string)setting('payment_lava_secret_key', ''));
    if ($shopId === '' || $secret === '') throw new RuntimeException('Lava не настроена администратором.');
    $payload = [
        'shopId' => $shopId,
        'sum' => (float)number_format((float)$order['amount_rub'], 2, '.', ''),
        'orderId' => (string)$order['order_no'],
        'hookUrl' => absolute_app_url('/payment/lava_webhook.php'),
        'successUrl' => absolute_app_url('/payment/success.php?order=' . rawurlencode((string)$order['order_no'])),
        'failUrl' => absolute_app_url('/payment/fail.php?order=' . rawurlencode((string)$order['order_no'])),
        'expire' => 60,
        'customFields' => json_encode(['order_id'=>(int)$order['id']], JSON_UNESCAPED_SLASHES),
        'comment' => mb_substr('Poker Wars — ' . (string)$package['title'], 0, 255),
    ];
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    $signature = hash_hmac('sha256', $json, $secret);
    $data = payment_curl_json('POST', 'https://api.lava.ru/business/invoice/create', $payload, ['Signature: ' . $signature]);
    $invoice = is_array($data['data'] ?? null) ? $data['data'] : $data;
    $url = (string)($invoice['url'] ?? $invoice['paymentUrl'] ?? '');
    if ($url === '') throw new RuntimeException('Lava не вернула ссылку на оплату.');
    return ['external_id'=>(string)($invoice['id'] ?? $invoice['invoiceId'] ?? ''),'redirect_url'=>$url,'payload'=>$data];
}

function lava_webhook_signature(string $raw): string
{
    return hash_hmac('sha256', $raw, (string)setting('payment_lava_webhook_key', ''));
}

function robokassa_payment_form(array $order, array $package): array
{
    $login = trim((string)setting('payment_robokassa_login', ''));
    $password1 = (string)setting('payment_robokassa_password1', '');
    if ($login === '' || $password1 === '') throw new RuntimeException('Robokassa не настроена администратором.');
    $outSum = number_format((float)$order['amount_rub'], 2, '.', '');
    $invId = (string)$order['id'];
    $hashAlgo = strtolower((string)setting('payment_robokassa_hash', 'MD5'));
    if (!in_array($hashAlgo, ['md5','sha256','sha512'], true)) $hashAlgo = 'md5';
    $signature = hash($hashAlgo, $login . ':' . $outSum . ':' . $invId . ':' . $password1);
    return [
        'action' => 'https://auth.robokassa.ru/Merchant/Index.aspx',
        'fields' => [
            'MerchantLogin'=>$login,
            'OutSum'=>$outSum,
            'InvId'=>$invId,
            'Description'=>mb_substr('Poker Wars — ' . (string)$package['title'],0,100),
            'SignatureValue'=>$signature,
            'Culture'=>'ru',
            'Encoding'=>'utf-8',
            'IsTest'=>(string)setting('payment_robokassa_test','1') === '1' ? '1' : '0',
            'Email'=>(string)($order['email'] ?? ''),
        ],
    ];
}

function robokassa_result_signature(string $outSum, string $invId): string
{
    $password2 = (string)setting('payment_robokassa_password2', '');
    $algo = strtolower((string)setting('payment_robokassa_hash', 'MD5'));
    if (!in_array($algo, ['md5','sha256','sha512'], true)) $algo = 'md5';
    return strtoupper(hash($algo, $outSum . ':' . $invId . ':' . $password2));
}

function webmoney_payment_form(array $order, array $package): array
{
    $purse = trim((string)setting('payment_webmoney_purse', ''));
    if (!preg_match('/^[A-Z][0-9]{12}$/', $purse)) throw new RuntimeException('WebMoney не настроен: укажите корректный кошелёк в админке.');
    $description = 'Poker Wars: ' . (string)$package['title'] . ', заказ ' . (string)$order['order_no'];
    return ['action'=>'https://merchant.wmtransfer.com/lmi/payment.asp','fields'=>[
        'LMI_PAYMENT_AMOUNT'=>number_format((float)$order['amount_rub'],2,'.',''),
        'LMI_PAYMENT_DESC_BASE64'=>base64_encode($description),
        'LMI_PAYMENT_NO'=>(string)$order['id'],
        'LMI_PAYEE_PURSE'=>$purse,
        'LMI_RESULT_URL'=>absolute_app_url('/payment/webmoney_result.php'),
        'LMI_SUCCESS_URL'=>absolute_app_url('/payment/success.php?order=' . rawurlencode((string)$order['order_no'])),
        'LMI_SUCCESS_METHOD'=>'2','LMI_FAIL_URL'=>absolute_app_url('/payment/fail.php?order=' . rawurlencode((string)$order['order_no'])),'LMI_FAIL_METHOD'=>'2','order_no'=>(string)$order['order_no'],
    ]];
}

function webmoney_signature(array $data): string
{
    $secret = (string)setting('payment_webmoney_secret_key', '');
    $base = (string)($data['LMI_PAYEE_PURSE'] ?? '') . (string)($data['LMI_PAYMENT_AMOUNT'] ?? '') . (string)($data['LMI_PAYMENT_NO'] ?? '') . (string)($data['LMI_MODE'] ?? '') . (string)($data['LMI_SYS_INVS_NO'] ?? '') . (string)($data['LMI_SYS_TRANS_NO'] ?? '') . (string)($data['LMI_SYS_TRANS_DATE'] ?? '') . $secret . (string)($data['LMI_PAYER_PURSE'] ?? '') . (string)($data['LMI_PAYER_WM'] ?? '');
    $method = strtoupper((string)setting('payment_webmoney_signature_method', 'SHA256'));
    return $method === 'MD5' ? strtoupper(md5($base)) : strtoupper(hash('sha256', $base));
}

function credit_payment_order(int $orderId, string $providerPaymentId = '', array $payload = []): bool
{
    $pdo = db();
    $ownTransaction = !$pdo->inTransaction();
    if ($ownTransaction) $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT * FROM payment_orders WHERE id = ? FOR UPDATE');
        $stmt->execute([$orderId]);
        $order = $stmt->fetch();
        if (!$order) throw new RuntimeException('Платёжный заказ не найден.');
        if ($order['status'] === 'paid') { if ($ownTransaction) $pdo->commit(); return false; }
        $pdo->prepare("UPDATE payment_orders SET status='paid', provider_payment_id=?, provider_payload=?, paid_at=NOW() WHERE id=?")
            ->execute([$providerPaymentId !== '' ? $providerPaymentId : $order['provider_payment_id'], json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $orderId]);
        $pdo->prepare('UPDATE users SET dice_currency = dice_currency + ? WHERE id = ?')->execute([(int)$order['dice_amount'], (int)$order['user_id']]);
        create_notification($pdo,(int)$order['user_id'],'payment','Платёж подтверждён','На баланс начислено ' . (int)$order['dice_amount'] . ' костей.','/shop.php');
        reward_add($pdo, (int)$order['user_id'], 'payment', 'Оплата прошла', 'Спасибо за покупку!', [['type' => 'dice', 'amount' => (int)$order['dice_amount']]], '', '', 'order:' . $orderId);
        if ($ownTransaction) $pdo->commit();
        return true;
    } catch (Throwable $e) {
        if ($ownTransaction && $pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}
