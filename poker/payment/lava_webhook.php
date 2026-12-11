<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo '{"ok":false}'; exit; }
// An empty key would make the HMAC computable by anyone: refuse until it is configured.
if ((string)setting('payment_lava_webhook_key', '') === '') { http_response_code(503); echo '{"ok":false,"error":"not configured"}'; exit; }
$raw=(string)file_get_contents('php://input');
$data=json_decode($raw,true);
if(!is_array($data)){http_response_code(400);echo '{"ok":false}';exit;}
$header=(string)($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['HTTP_SIGNATURE'] ?? '');
$header=preg_replace('/^Bearer\s+/i','',$header) ?? $header;
$expected=lava_webhook_signature($raw);
if($header==='' || !hash_equals(strtolower($expected),strtolower(trim($header)))){http_response_code(403);echo '{"ok":false,"error":"signature"}';exit;}
$payload=is_array($data['data']??null)?$data['data']:$data;
$status=strtolower((string)($payload['status'] ?? $payload['invoiceStatus'] ?? $payload['type'] ?? ''));
if(!in_array($status,['success','succeeded','paid','completed','1'],true)){echo '{"ok":true}';exit;}
$orderNo=(string)($payload['orderId'] ?? $payload['order_id'] ?? $payload['order'] ?? '');
$stmt=db()->prepare("SELECT * FROM payment_orders WHERE order_no=? AND provider='lava' LIMIT 1");
$stmt->execute([$orderNo]);$order=$stmt->fetch();
if(!$order){http_response_code(404);echo '{"ok":false,"error":"order"}';exit;}
$sum=(float)($payload['sum'] ?? $payload['amount'] ?? 0);
if(number_format($sum,2,'.','')!==number_format((float)$order['amount_rub'],2,'.','')){http_response_code(400);echo '{"ok":false,"error":"amount"}';exit;}
try{credit_payment_order((int)$order['id'],(string)($payload['invoiceId']??$payload['id']??''),$data);echo '{"ok":true}';}
catch(Throwable $e){http_response_code(500);echo '{"ok":false}';}
