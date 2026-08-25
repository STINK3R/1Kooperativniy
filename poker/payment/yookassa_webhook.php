<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo '{"ok":false}'; exit; }
$payload = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($payload) || (string)($payload['event'] ?? '') !== 'payment.succeeded') { echo '{"ok":true}'; exit; }
$paymentId = (string)($payload['object']['id'] ?? '');
if ($paymentId === '') { http_response_code(400); echo '{"ok":false}'; exit; }
try {
    // Never trust only the incoming body: confirm the final status directly through the provider API.
    $payment = yookassa_payment_info($paymentId);
    if ((string)($payment['status'] ?? '') !== 'succeeded' || empty($payment['paid'])) throw new RuntimeException('Платёж ещё не подтверждён.');
    if (!empty($payment['test']) && (string)setting('payment_yookassa_accept_test', '0') !== '1') throw new RuntimeException('Тестовые платежи не начисляются.');
    $orderId = (int)($payment['metadata']['order_id'] ?? 0);
    $stmt = db()->prepare("SELECT id,amount_rub,provider FROM payment_orders WHERE id=? AND provider IN ('yookassa','bank_card','sbp_qr') LIMIT 1");
    $stmt->execute([$orderId]);
    $order = $stmt->fetch();
    if (!$order) throw new RuntimeException('Заказ не найден.');
    $paidValue = number_format((float)($payment['amount']['value'] ?? 0), 2, '.', '');
    $orderValue = number_format((float)$order['amount_rub'], 2, '.', '');
    if ($paidValue !== $orderValue || (string)($payment['amount']['currency'] ?? '') !== 'RUB') throw new RuntimeException('Сумма платежа не совпадает.');
    credit_payment_order((int)$order['id'], $paymentId, $payment);
    echo '{"ok":true}';
} catch (Throwable $e) {
    http_response_code(400);
    echo json_encode(['ok'=>false,'error'=>$e->getMessage()], JSON_UNESCAPED_UNICODE);
}
