<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
header('Content-Type: text/plain; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo 'POST required'; exit; }
$secret = (string)setting('payment_yoomoney_secret','');
if ($secret === '') { http_response_code(503); echo 'Not configured'; exit; }
$received = strtolower(trim((string)($_POST['sign'] ?? '')));
$expected = strtolower(yoomoney_notification_signature($_POST));
if ($received === '' || !hash_equals($expected,$received)) { http_response_code(403); echo 'Invalid signature'; exit; }
if ((string)($_POST['currency'] ?? '') !== '643' || filter_var($_POST['unaccepted'] ?? false,FILTER_VALIDATE_BOOLEAN)) { http_response_code(400); echo 'Invalid payment'; exit; }
$orderNo = trim((string)($_POST['label'] ?? ''));
$stmt = db()->prepare("SELECT * FROM payment_orders WHERE order_no=? AND provider='yoomoney' LIMIT 1");
$stmt->execute([$orderNo]);
$order=$stmt->fetch();
if(!$order){http_response_code(404);echo 'Order not found';exit;}
$receivedAmount = number_format((float)($_POST['withdraw_amount'] ?? $_POST['amount'] ?? 0),2,'.','');
$expectedAmount = number_format((float)$order['amount_rub'],2,'.','');
if($receivedAmount!==$expectedAmount){http_response_code(400);echo 'Amount mismatch';exit;}
try{
    credit_payment_order((int)$order['id'],(string)($_POST['operation_id'] ?? ''),$_POST);
    echo 'OK';
}catch(Throwable $e){http_response_code(500);echo 'Processing error';}
