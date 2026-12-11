<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
header('Content-Type: text/plain; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo 'POST required'; exit; }
// An empty Secret Key would make the hash computable by anyone: refuse until it is configured.
if ((string)setting('payment_webmoney_secret_key', '') === '') { http_response_code(503); echo 'Not configured'; exit; }
$orderId = (int)($_POST['LMI_PAYMENT_NO'] ?? 0);
$stmt = db()->prepare("SELECT * FROM payment_orders WHERE id=? AND provider='webmoney' LIMIT 1");
$stmt->execute([$orderId]);
$order = $stmt->fetch();
if (!$order) { http_response_code(404); echo 'Order not found'; exit; }
$expectedPurse = strtoupper(trim((string)setting('payment_webmoney_purse', '')));
$receivedPurse = strtoupper(trim((string)($_POST['LMI_PAYEE_PURSE'] ?? '')));
$receivedAmount = number_format((float)($_POST['LMI_PAYMENT_AMOUNT'] ?? 0), 2, '.', '');
$expectedAmount = number_format((float)$order['amount_rub'], 2, '.', '');
if ($receivedPurse !== $expectedPurse || $receivedAmount !== $expectedAmount) { http_response_code(400); echo 'Invalid payment data'; exit; }
if ((string)($_POST['LMI_PREREQUEST'] ?? '') === '1') { echo 'YES'; exit; }
if ((string)($_POST['LMI_MODE'] ?? '0') !== '0' && (string)setting('payment_webmoney_accept_test', '0') !== '1') { http_response_code(403); echo 'Test payments disabled'; exit; }
$receivedHash = strtoupper(trim((string)($_POST['LMI_HASH'] ?? '')));
if ($receivedHash === '' || !hash_equals(webmoney_signature($_POST), $receivedHash)) { http_response_code(403); echo 'Invalid signature'; exit; }
try {
    $safePayload = [];
    foreach (['LMI_PAYEE_PURSE','LMI_PAYMENT_AMOUNT','LMI_PAYMENT_NO','LMI_MODE','LMI_SYS_INVS_NO','LMI_SYS_TRANS_NO','LMI_SYS_TRANS_DATE','LMI_PAYER_PURSE','LMI_PAYER_WM'] as $key) {
        if (isset($_POST[$key])) $safePayload[$key] = (string)$_POST[$key];
    }
    credit_payment_order((int)$order['id'], (string)($_POST['LMI_SYS_TRANS_NO'] ?? ''), $safePayload);
    echo 'YES';
} catch (Throwable $e) {
    http_response_code(500);
    echo 'Payment processing error';
}
