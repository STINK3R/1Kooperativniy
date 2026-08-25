<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user=require_auth(true);
$data=input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$key=(string)($data['task_key'] ?? '');
$tasks=daily_tasks_for_user((int)$user['id']);
$task=null;
foreach($tasks as $candidate){if($candidate['key']===$key){$task=$candidate;break;}}
if(!$task) json_response(['ok'=>false,'error'=>'Задание не найдено.'],404);
if(!$task['completed']) json_response(['ok'=>false,'error'=>'Задание ещё не выполнено.'],422);
if($task['claimed']) json_response(['ok'=>false,'error'=>'Награда уже получена.'],422);
$pdo=db();
try{
    $pdo->beginTransaction();
    $pdo->prepare('INSERT INTO daily_task_claims (user_id,task_key,claim_date,reward_coins,reward_dice) VALUES (?,?,CURRENT_DATE(),?,?)')
        ->execute([(int)$user['id'],$key,(int)$task['reward_coins'],(int)$task['reward_dice']]);
    $pdo->prepare('UPDATE users SET coins=coins+?,dice_currency=dice_currency+? WHERE id=?')
        ->execute([(int)$task['reward_coins'],(int)$task['reward_dice'],(int)$user['id']]);
    $eventKey='daily:'.date('Y-m-d').':'.$key;
    $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND type='daily_task' AND event_key=?")
        ->execute([(int)$user['id'],$eventKey]);
    $pdo->commit();
    json_response(['ok'=>true]);
}catch(Throwable $e){
    if($pdo->inTransaction())$pdo->rollBack();
    json_response(['ok'=>false,'error'=>'Не удалось начислить награду.'],422);
}
