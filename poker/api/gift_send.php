<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user=require_auth(true);
$data=input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$friendId=(int)($data['friend_id']??0);
$giftId=(int)($data['gift_id']??0);
$message=trim(preg_replace('/\s+/u',' ',(string)($data['message']??''))??'');
if(mb_strlen($message)>180) json_response(['ok'=>false,'error'=>'Сообщение слишком длинное.'],422);
$pdo=db();
try{
    // Повтор того же нажатия после обрыва связи не отправит второй подарок
    $sent=once_per_attempt('gift',$data['attempt']??null,static function() use($pdo,$user,$friendId,$giftId,$message): array {
    $pdo->beginTransaction();
    // Lock the sender first: the daily limit below is then counted with no parallel gift in flight.
    $stmt=$pdo->prepare('SELECT dice_currency FROM users WHERE id=? FOR UPDATE');$stmt->execute([(int)$user['id']]);$senderDice=(int)$stmt->fetchColumn();
    if(!are_friends($pdo,(int)$user['id'],$friendId)) throw new RuntimeException('Подарки можно отправлять только друзьям.');
    if(users_have_block_relation((int)$user['id'],$friendId)) throw new RuntimeException('Подарок недоступен из-за чёрного списка.');
    $limit=setting_int('friend_gift_daily_limit',10,1,100);
    $stmt=$pdo->prepare('SELECT COUNT(*) FROM friend_gifts WHERE sender_id=? AND created_at>=CURRENT_DATE()');$stmt->execute([(int)$user['id']]);
    if((int)$stmt->fetchColumn()>=$limit) throw new RuntimeException('Сегодня вы уже отправили максимальное количество подарков.');
    $stmt=$pdo->prepare('SELECT * FROM friend_gift_catalog WHERE id=? AND is_active=1 FOR UPDATE');$stmt->execute([$giftId]);$gift=$stmt->fetch();
    if(!$gift) throw new RuntimeException('Подарок недоступен.');
    if($senderDice<(int)$gift['price_dice']) throw new RuntimeException('Недостаточно костей.');
    $pdo->prepare('UPDATE users SET dice_currency=dice_currency-? WHERE id=?')->execute([(int)$gift['price_dice'],(int)$user['id']]);
    $pdo->prepare('UPDATE users SET coins=coins+?,dice_currency=dice_currency+? WHERE id=?')->execute([(int)$gift['reward_coins'],(int)$gift['reward_dice'],$friendId]);
    $pdo->prepare('INSERT INTO friend_gifts (catalog_id,sender_id,receiver_id,gift_title,price_dice,reward_coins,reward_dice,message) VALUES (?,?,?,?,?,?,?,?)')->execute([$giftId,(int)$user['id'],$friendId,(string)$gift['title'],(int)$gift['price_dice'],(int)$gift['reward_coins'],(int)$gift['reward_dice'],$message]);
    $sentId=(int)$pdo->lastInsertId();
    create_notification($pdo,$friendId,'friend_gift','Новый подарок от ' . (string)$user['username'],(string)$gift['title'] . ': +' . number_format((int)$gift['reward_coins'],0,',',' ') . ' монет' . ((int)$gift['reward_dice']>0?' и +' . (int)$gift['reward_dice'] . ' костей':''),'/friends.php');
    reward_add($pdo, $friendId, 'gift', 'Подарок от ' . (string)$user['username'], $message !== '' ? '«' . $message . '»' : (string)$gift['title'],
        [['type' => 'coins', 'amount' => (int)$gift['reward_coins']], ['type' => 'dice', 'amount' => (int)$gift['reward_dice']]], '', '', 'gift:' . $sentId);
    $pdo->commit();
    return ['message'=>'Подарок отправлен.'];
    });
    current_user(true);
    json_response(['ok'=>true]+$sent);
}catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();json_response(['ok'=>false,'error'=>public_error_message($e)],422);}
