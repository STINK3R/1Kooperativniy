<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
header('Content-Type: text/plain; charset=utf-8');
// An empty Password #2 would make the signature computable by anyone: refuse until it is configured.
if ((string)setting('payment_robokassa_password2', '') === '') { http_response_code(503); echo 'Not configured'; exit; }
$outSum=number_format((float)($_REQUEST['OutSum']??0),2,'.','');
$invId=(string)($_REQUEST['InvId']??'');
$received=strtoupper(trim((string)($_REQUEST['SignatureValue']??'')));
if($invId==='' || $received==='' || !hash_equals(robokassa_result_signature($outSum,$invId),$received)){http_response_code(403);echo 'bad sign';exit;}
$stmt=db()->prepare("SELECT * FROM payment_orders WHERE id=? AND provider='robokassa' LIMIT 1");
$stmt->execute([(int)$invId]);$order=$stmt->fetch();
if(!$order){http_response_code(404);echo 'order not found';exit;}
if($outSum!==number_format((float)$order['amount_rub'],2,'.','')){http_response_code(400);echo 'amount mismatch';exit;}
try{credit_payment_order((int)$order['id'],'robokassa-' . $invId,$_REQUEST);echo 'OK' . $invId;}
catch(Throwable $e){http_response_code(500);echo 'processing error';}
