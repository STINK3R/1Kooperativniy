<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require __DIR__ . '/../includes/layout.php';
$admin=require_admin();
require_admin_route();
$section=(string)($_GET['section']??'dashboard');
$error='';
$auditId=0;

function admin_save_settings(PDO $pdo,array $values): void{
    $stmt=$pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    foreach($values as $key=>$value)$stmt->execute([$key,(string)$value]);
}
/** Игрок по нику или ID (для инструментов админки). */
function admin_find_user(PDO $pdo,string $query): ?array{
    $query=trim($query);if($query==='')return null;
    if(ctype_digit($query)){$stmt=$pdo->prepare('SELECT * FROM users WHERE id=? LIMIT 1');$stmt->execute([(int)$query]);$row=$stmt->fetch();if($row)return $row;}
    $stmt=$pdo->prepare('SELECT * FROM users WHERE username=? LIMIT 1');$stmt->execute([ltrim($query,'@')]);
    return $stmt->fetch()?:null;
}
function admin_secret_value(string $postKey,string $settingKey): string{
    $value=trim((string)($_POST[$postKey]??''));
    return $value!==''?$value:(string)setting($settingKey,'');
}

if($_SERVER['REQUEST_METHOD']==='POST'){
    try{
        verify_csrf($_POST['csrf']??null);
        $action=(string)($_POST['action']??'');
        $pdo=db();
        $auditId=admin_audit_begin((int)$admin['id'],$action,$_POST);
        if($action==='download_backup'){
            header('Content-Type: application/sql; charset=utf-8');
            header('Content-Disposition: attachment; filename="poker-wars-backup-'.date('Ymd-His').'.sql"');
            header('X-Content-Type-Options: nosniff');
            stream_database_backup($pdo);exit;
        }
        if($action==='save_system_settings'){
            $allowlist=trim((string)($_POST['admin_ip_allowlist']??''));
            foreach(preg_split('/[\s,;]+/',$allowlist)?:[] as $ip){if($ip!==''&&!filter_var($ip,FILTER_VALIDATE_IP))throw new RuntimeException('В белом списке админки указан некорректный IP: '.$ip);}
            admin_save_settings($pdo,[
                'maintenance_mode'=>isset($_POST['maintenance_mode'])?'1':'0',
                'maintenance_message'=>mb_substr(trim((string)($_POST['maintenance_message']??'')),0,500),
                'force_https'=>isset($_POST['force_https'])?'1':'0',
                'admin_ip_allowlist'=>$allowlist,
                'session_idle_minutes'=>(string)min(1440,max(15,(int)($_POST['session_idle_minutes']??180))),
                'session_rotate_minutes'=>(string)min(240,max(5,(int)($_POST['session_rotate_minutes']??30))),
                'login_max_attempts'=>(string)min(20,max(3,(int)($_POST['login_max_attempts']??5))),
                'login_lock_minutes'=>(string)min(1440,max(5,(int)($_POST['login_lock_minutes']??30))),
            ]);
            flash('success','Системные настройки сохранены.');redirect(admin_url('system'));
        }
        if($action==='rotate_cron_token'){
            try{$token=bin2hex(random_bytes(24));}catch(Throwable $ignored){$token=hash('sha256',uniqid('',true));}
            admin_save_settings($pdo,['cron_token'=>$token]);flash('success','Секретный токен Cron обновлён.');redirect(admin_url('system'));
        }
        if($action==='run_maintenance'){
            $result=run_scheduled_maintenance(true);flash('success','Обслуживание выполнено: очищено '.((int)$result['notifications']+(int)$result['login_attempts']+(int)$result['audit_logs']).' записей.');redirect(admin_url('system'));
        }
        if($action==='clear_runtime_cache'){
            $removed=clear_runtime_cache();flash('success','Кэш очищен. Удалено файлов: '.$removed.'.');redirect(admin_url('system'));
        }
        if($action==='save_settings'){
            $route=strtolower(trim((string)($_POST['admin_route_slug']??admin_route_slug())));
            if(!preg_match('/^[a-z0-9][a-z0-9-]{11,63}$/',$route))throw new RuntimeException('Закрытый путь админки: 12–64 символа, только латинские буквы, цифры и дефис.');
            admin_save_settings($pdo,[
                'site_name'=>trim((string)($_POST['site_name']??'Poker Wars'))?:'Poker Wars',
                'registration_enabled'=>isset($_POST['registration_enabled'])?'1':'0',
                'lobby_chat_enabled'=>isset($_POST['lobby_chat_enabled'])?'1':'0',
                'game_turn_seconds'=>(string)min(120,max(15,(int)($_POST['game_turn_seconds']??60))),
                'table_music_enabled'=>isset($_POST['table_music_enabled'])?'1':'0',
                'table_music_volume'=>(string)min(100,max(0,(int)($_POST['table_music_volume']??22))),
                'room_invite_expire_minutes'=>(string)min(180,max(5,(int)($_POST['room_invite_expire_minutes']??30))),
                'bot_tables_enabled'=>isset($_POST['bot_tables_enabled'])?'1':'0',
                'bot_tables_target'=>(string)min(20,max(1,(int)($_POST['bot_tables_target']??5))),
                'bot_think_seconds'=>(string)min(12,max(1,(int)($_POST['bot_think_seconds']??3))),
                'payment_provider'=>isset($_POST['payment_manual_enabled'])?'manual':'disabled',
                'payment_yookassa_enabled'=>isset($_POST['payment_yookassa_enabled'])?'1':'0',
                'payment_yookassa_shop_id'=>trim((string)($_POST['payment_yookassa_shop_id']??'')),
                'payment_yookassa_secret_key'=>admin_secret_value('payment_yookassa_secret_key','payment_yookassa_secret_key'),
                'payment_yookassa_receipt_enabled'=>isset($_POST['payment_yookassa_receipt_enabled'])?'1':'0',
                'payment_yookassa_accept_test'=>isset($_POST['payment_yookassa_accept_test'])?'1':'0',
                'payment_yookassa_vat_code'=>(string)min(6,max(1,(int)($_POST['payment_yookassa_vat_code']??1))),
                'payment_yoomoney_enabled'=>isset($_POST['payment_yoomoney_enabled'])?'1':'0',
                'payment_yoomoney_wallet'=>trim((string)($_POST['payment_yoomoney_wallet']??'')),
                'payment_yoomoney_secret'=>admin_secret_value('payment_yoomoney_secret','payment_yoomoney_secret'),
                'payment_cards_enabled'=>isset($_POST['payment_cards_enabled'])?'1':'0',
                'payment_sbp_enabled'=>isset($_POST['payment_sbp_enabled'])?'1':'0',
                'payment_lava_enabled'=>isset($_POST['payment_lava_enabled'])?'1':'0',
                'payment_lava_shop_id'=>trim((string)($_POST['payment_lava_shop_id']??'')),
                'payment_lava_secret_key'=>admin_secret_value('payment_lava_secret_key','payment_lava_secret_key'),
                'payment_lava_webhook_key'=>admin_secret_value('payment_lava_webhook_key','payment_lava_webhook_key'),
                'payment_robokassa_enabled'=>isset($_POST['payment_robokassa_enabled'])?'1':'0',
                'payment_robokassa_login'=>trim((string)($_POST['payment_robokassa_login']??'')),
                'payment_robokassa_password1'=>admin_secret_value('payment_robokassa_password1','payment_robokassa_password1'),
                'payment_robokassa_password2'=>admin_secret_value('payment_robokassa_password2','payment_robokassa_password2'),
                'payment_robokassa_hash'=>in_array(strtoupper((string)($_POST['payment_robokassa_hash']??'MD5')),['MD5','SHA256','SHA512'],true)?strtoupper((string)$_POST['payment_robokassa_hash']):'MD5',
                'payment_robokassa_test'=>isset($_POST['payment_robokassa_test'])?'1':'0',
                'payment_webmoney_enabled'=>isset($_POST['payment_webmoney_enabled'])?'1':'0',
                'payment_webmoney_purse'=>strtoupper(trim((string)($_POST['payment_webmoney_purse']??''))),
                'payment_webmoney_secret_key'=>admin_secret_value('payment_webmoney_secret_key','payment_webmoney_secret_key'),
                'payment_webmoney_signature_method'=>strtoupper((string)($_POST['payment_webmoney_signature_method']??'SHA256'))==='MD5'?'MD5':'SHA256',
                'payment_webmoney_accept_test'=>isset($_POST['payment_webmoney_accept_test'])?'1':'0',
                'payment_shop_text'=>trim((string)($_POST['payment_shop_text']??'')),
                'leave_penalty_percent'=>(string)min(500,max(0,(int)($_POST['leave_penalty_percent']??50))),
                'abandon_reward_first'=>(string)min(100,max(0,(int)($_POST['abandon_reward_first']??50))),
                'abandon_reward_second'=>(string)min(100,max(0,(int)($_POST['abandon_reward_second']??30))),
                'abandon_reward_third'=>(string)min(100,max(0,(int)($_POST['abandon_reward_third']??10))),
                'abandon_reward_daily_limit'=>(string)min(3,max(0,(int)($_POST['abandon_reward_daily_limit']??3))),
                'friend_gift_daily_limit'=>(string)min(100,max(1,(int)($_POST['friend_gift_daily_limit']??10))),
                'extension_upload_max_mb'=>(string)min(100,max(1,(int)($_POST['extension_upload_max_mb']??20))),
                'admin_route_slug'=>$route,
            ]);
            flash('success','Настройки сохранены.');redirect('/control/'.rawurlencode($route).'/?section=settings');
        }
        if($action==='save_header'){
            $accent=strtoupper(trim((string)($_POST['header_accent']??'#DDBA68')));
            $accent2=strtoupper(trim((string)($_POST['header_accent_secondary']??'#2CD9A8')));
            if(!preg_match('/^#[0-9A-F]{6}$/',$accent)||!preg_match('/^#[0-9A-F]{6}$/',$accent2))throw new RuntimeException('Цвета шапки должны быть в формате #RRGGBB.');
            admin_save_settings($pdo,[
                'header_brand_title'=>mb_substr(trim((string)($_POST['header_brand_title']??'Poker Wars')),0,40),
                'header_brand_subtitle'=>mb_substr(trim((string)($_POST['header_brand_subtitle']??'PRIVATE DICE CLUB')),0,60),
                'header_announcement'=>mb_substr(trim((string)($_POST['header_announcement']??'')),0,120),
                'header_announcement_url'=>mb_substr(safe_link_url((string)($_POST['header_announcement_url']??'')),0,255),
                'header_accent'=>$accent,'header_accent_secondary'=>$accent2,
                'header_show_wallets'=>isset($_POST['header_show_wallets'])?'1':'0','header_show_profile'=>isset($_POST['header_show_profile'])?'1':'0',
            ]);
            flash('success','Шапка игры обновлена.');redirect(admin_url('header'));
        }
        if($action==='update_user'){
            $uid=(int)($_POST['user_id']??0);$coins=max(0,(int)($_POST['coins']??0));$dice=max(0,(int)($_POST['dice_currency']??0));
            $isBanned=isset($_POST['is_banned'])?1:0;$isAdmin=isset($_POST['is_admin'])?1:0;
            if($uid===(int)$admin['id']&&$isAdmin!==1)throw new RuntimeException('Нельзя снять права администратора с текущего аккаунта.');
            $pdo->prepare("UPDATE users SET coins=?,dice_currency=?,is_banned=?,is_admin=?,ban_reason=CASE WHEN ?=0 THEN '' WHEN ban_reason='' THEN 'Блокировка из админки' ELSE ban_reason END,banned_at=CASE WHEN ?=0 THEN NULL ELSE COALESCE(banned_at,NOW()) END WHERE id=?")->execute([$coins,$dice,$isBanned,$isAdmin,$isBanned,$isBanned,$uid]);
            flash('success','Пользователь обновлён.');redirect(admin_url('users'));
        }
        if($action==='moderate_chat'){
            $uid=(int)($_POST['user_id']??0);$mode=(string)($_POST['moderation_mode']??'warning');$message=mb_substr(trim((string)($_POST['moderation_message']??'Нарушение правил общения.')),0,255);$minutes=max(1,min(43200,(int)($_POST['mute_minutes']??60)));
            if($mode==='warning'){
                $pdo->prepare('UPDATE users SET chat_warning_count=chat_warning_count+1 WHERE id=?')->execute([$uid]);
                $pdo->prepare("INSERT INTO chat_moderation_logs (user_id,admin_id,action_type,message,expires_at) VALUES (?,?,'warning',?,DATE_ADD(NOW(),INTERVAL 24 HOUR))")->execute([$uid,(int)$admin['id'],$message]);
                create_notification($pdo,$uid,'chat_warning','Предупреждение модератора',$message,'/lobby.php');
            }elseif($mode==='mute'){
                $muteUntil=date('Y-m-d H:i:s',time()+$minutes*60);
                $pdo->prepare('UPDATE users SET chat_muted_until=? WHERE id=?')->execute([$muteUntil,$uid]);
                $pdo->prepare("INSERT INTO chat_moderation_logs (user_id,admin_id,action_type,message,expires_at) VALUES (?,?,'mute',?,?)")->execute([$uid,(int)$admin['id'],$message,$muteUntil]);
                create_notification($pdo,$uid,'chat_mute','Чат временно отключён',$message.' До '.date('d.m.Y H:i',strtotime($muteUntil)).'.','/lobby.php');
            }else{
                $pdo->prepare('UPDATE users SET chat_muted_until=NULL WHERE id=?')->execute([$uid]);
                $pdo->prepare("INSERT INTO chat_moderation_logs (user_id,admin_id,action_type,message) VALUES (?,?,'unmute',?)")->execute([$uid,(int)$admin['id'],$message]);
            }
            flash('success','Модерация применена.');redirect(admin_url('users'));
        }
        if($action==='save_package'){
            $id=(int)($_POST['package_id']??0);$title=trim((string)($_POST['title']??''));$amount=max(1,(int)($_POST['dice_amount']??1));$price=max(1,(float)($_POST['price_rub']??1));$bonus=min(100,max(0,(int)($_POST['bonus_percent']??0)));$active=isset($_POST['is_active'])?1:0;
            if($title==='')throw new RuntimeException('Укажите название пакета.');
            if($id>0)$pdo->prepare('UPDATE payment_packages SET title=?,dice_amount=?,price_rub=?,bonus_percent=?,is_active=? WHERE id=?')->execute([$title,$amount,$price,$bonus,$active,$id]);
            else $pdo->prepare('INSERT INTO payment_packages (title,dice_amount,price_rub,bonus_percent,is_active,sort_order) VALUES (?,?,?,?,?,100)')->execute([$title,$amount,$price,$bonus,$active]);
            flash('success','Набор костей сохранён.');redirect(admin_url('payments'));
        }
        if($action==='save_coin_package'){
            $id=(int)($_POST['coin_package_id']??0);$title=trim((string)($_POST['title']??''));$coins=max(1,(int)($_POST['coins_amount']??1));$price=max(1,(int)($_POST['price_dice']??1));$bonus=min(200,max(0,(int)($_POST['bonus_percent']??0)));$badge=mb_substr(trim((string)($_POST['badge']??'')),0,40);$active=isset($_POST['is_active'])?1:0;
            if($title==='')throw new RuntimeException('Укажите название набора монет.');
            if($id>0)$pdo->prepare('UPDATE coin_packages SET title=?,coins_amount=?,price_dice=?,bonus_percent=?,badge=?,is_active=? WHERE id=?')->execute([$title,$coins,$price,$bonus,$badge,$active,$id]);
            else $pdo->prepare('INSERT INTO coin_packages (title,coins_amount,price_dice,bonus_percent,badge,is_active,sort_order) VALUES (?,?,?,?,?,?,100)')->execute([$title,$coins,$price,$bonus,$badge,$active]);
            flash('success','Набор монет сохранён.');redirect(admin_url('payments'));
        }
        if($action==='mark_order_paid'){
            $orderId=(int)($_POST['order_id']??0);credit_payment_order($orderId,'admin-manual',['confirmed_by_admin'=>(int)$admin['id']]);flash('success','Заказ подтверждён.');redirect(admin_url('payments'));
        }
        if($action==='save_daily_task'){
            $id=(int)($_POST['task_id']??0);$key=strtolower(preg_replace('/[^a-z0-9_-]/','',(string)($_POST['task_key']??''))??'');$type=(string)($_POST['task_type']??'play_games');
            if(!in_array($type,['play_games','win_games','chat_messages','send_gifts','score_points'],true))$type='play_games';
            $title=trim((string)($_POST['title']??''));$description=mb_substr(trim((string)($_POST['description']??'')),0,255);$target=max(1,(int)($_POST['target_value']??1));$coins=max(0,(int)($_POST['reward_coins']??0));$dice=max(0,(int)($_POST['reward_dice']??0));$icon=preg_replace('/[^a-z0-9_-]/i','',(string)($_POST['icon']??'dice'))?:'dice';$sort=(int)($_POST['sort_order']??0);$active=isset($_POST['is_active'])?1:0;
            if($key===''||$title==='')throw new RuntimeException('Укажите системный ключ и название задания.');
            if($id>0)$pdo->prepare('UPDATE daily_tasks SET task_key=?,task_type=?,title=?,description=?,target_value=?,reward_coins=?,reward_dice=?,icon=?,sort_order=?,is_active=? WHERE id=?')->execute([$key,$type,$title,$description,$target,$coins,$dice,$icon,$sort,$active,$id]);
            else $pdo->prepare('INSERT INTO daily_tasks (task_key,task_type,title,description,target_value,reward_coins,reward_dice,icon,sort_order,is_active) VALUES (?,?,?,?,?,?,?,?,?,?)')->execute([$key,$type,$title,$description,$target,$coins,$dice,$icon,$sort,$active]);
            flash('success','Ежедневное задание сохранено.');redirect(admin_url('missions'));
        }
        if($action==='save_nickname_color'){
            $id=(int)($_POST['color_id']??0);$name=trim((string)($_POST['name']??''));$description=mb_substr(trim((string)($_POST['description']??'')),0,180);$badge=mb_substr(trim((string)($_POST['badge']??'')),0,40);$primary=strtoupper(trim((string)($_POST['hex_color']??'')));$secondary=strtoupper(trim((string)($_POST['secondary_color']??'')));$tertiary=strtoupper(trim((string)($_POST['tertiary_color']??'')));
            foreach([$primary,$secondary,$tertiary]as$hex)if(!preg_match('/^#[0-9A-F]{6}$/',$hex))throw new RuntimeException('Цвета должны быть в формате #RRGGBB.');
            $effect=safe_nickname_effect($_POST['effect']??'solid');$price=max(0,(int)($_POST['price_dice']??0));$rarity=in_array((string)($_POST['rarity']??''),['common','rare','epic','legendary','mythic'],true)?(string)$_POST['rarity']:'common';$sort=(int)($_POST['sort_order']??100);$active=isset($_POST['is_active'])?1:0;
            if($name==='')throw new RuntimeException('Укажите название эффекта.');
            if($id>0){$pdo->prepare('UPDATE nickname_colors SET name=?,description=?,badge=?,hex_color=?,secondary_color=?,tertiary_color=?,effect=?,price_dice=?,rarity=?,sort_order=?,is_active=? WHERE id=?')->execute([$name,$description,$badge,$primary,$secondary,$tertiary,$effect,$price,$rarity,$sort,$active,$id]);$pdo->prepare('UPDATE users SET nickname_color=?,nickname_color_secondary=?,nickname_color_tertiary=?,nickname_effect=? WHERE nickname_style_id=?')->execute([$primary,$secondary,$tertiary,$effect,$id]);}
            else $pdo->prepare('INSERT INTO nickname_colors (name,description,badge,hex_color,secondary_color,tertiary_color,effect,price_dice,rarity,sort_order,is_active) VALUES (?,?,?,?,?,?,?,?,?,?,?)')->execute([$name,$description,$badge,$primary,$secondary,$tertiary,$effect,$price,$rarity,$sort,$active]);
            flash('success','Эффект ника сохранён.');redirect(admin_url('colors'));
        }
        if($action==='save_dice_skin'){
            $id=(int)($_POST['dice_skin_id']??0);
            $slug=strtolower(trim((string)($_POST['slug']??'')));
            $slug=preg_replace('/[^a-z0-9_-]/','',$slug)?:'';
            $name=mb_substr(trim((string)($_POST['name']??'')),0,80);
            $description=mb_substr(trim((string)($_POST['description']??'')),0,255);
            $badge=mb_substr(trim((string)($_POST['badge']??'')),0,40);
            $face=strtoupper(trim((string)($_POST['face_color']??'#F3E8C9')));
            $pip=strtoupper(trim((string)($_POST['pip_color']??'#17130E')));
            $edge=strtoupper(trim((string)($_POST['edge_color']??'#C7A45A')));
            $glow=strtoupper(trim((string)($_POST['glow_color']??'#DDBA68')));
            foreach([$face,$pip,$edge,$glow] as $hex)if(!preg_match('/^#[0-9A-F]{6}$/',$hex))throw new RuntimeException('Цвета скина должны быть в формате #RRGGBB.');
            $material=safe_dice_material($_POST['material']??'ivory');
            $price=max(0,(int)($_POST['price_dice']??0));
            $rarity=in_array((string)($_POST['rarity']??''),['common','rare','epic','legendary','mythic'],true)?(string)$_POST['rarity']:'common';
            $sort=(int)($_POST['sort_order']??100);$active=isset($_POST['is_active'])?1:0;
            if($slug===''||$name==='')throw new RuntimeException('Укажите системный ключ и название скина.');
            if($id>0)$pdo->prepare('UPDATE dice_skins SET slug=?,name=?,description=?,badge=?,face_color=?,pip_color=?,edge_color=?,glow_color=?,material=?,price_dice=?,rarity=?,sort_order=?,is_active=? WHERE id=?')->execute([$slug,$name,$description,$badge,$face,$pip,$edge,$glow,$material,$price,$rarity,$sort,$active,$id]);
            else $pdo->prepare('INSERT INTO dice_skins (slug,name,description,badge,face_color,pip_color,edge_color,glow_color,material,price_dice,rarity,sort_order,is_active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute([$slug,$name,$description,$badge,$face,$pip,$edge,$glow,$material,$price,$rarity,$sort,$active]);
            flash('success','Скин костей сохранён.');redirect(admin_url('dice-skins'));
        }
        if(in_array($action,['save_hero_settings','save_hero_card','upload_hero_art','delete_hero_art','hero_give_pack','hero_give_card','hero_take_card'],true)){
            $heroBack=admin_url('hero-cards');
            $heroUserParam=trim((string)($_POST['hero_user']??''));
            if($heroUserParam!=='')$heroBack.='&hero_user='.rawurlencode($heroUserParam);
            if($action==='save_hero_settings'){
                $values=[];
                foreach(hero_balance_limits() as $key=>[$min,$max]){
                    if($key==='hero_cards_enabled'){$values[$key]=isset($_POST[$key])?1:0;continue;}
                    if(!isset($_POST[$key]))continue;
                    $values[$key]=max($min,min($max,(int)$_POST[$key]));
                }
                $weights=0;foreach(['common','rare','epic','legendary'] as $r)$weights+=(int)($values['hero_weight_'.$r]??hero_setting('hero_weight_'.$r));
                if($weights<=0)throw new RuntimeException('Сумма шансов выпадения должна быть больше нуля.');
                admin_save_settings($pdo,$values);
                flash('success','Настройки карточек сохранены.');redirect(admin_url('hero-cards'));
            }
            if($action==='save_hero_card'){
                $cardId=(int)($_POST['card_id']??0);
                $factions=hero_factions();
                $name=mb_substr(trim((string)($_POST['name']??'')),0,60);
                $description=mb_substr(trim((string)($_POST['description']??'')),0,180);
                $icon=mb_substr(trim((string)($_POST['icon']??'')),0,4);
                $rarity=(string)($_POST['rarity']??'common');
                if(!isset(hero_rarity_meta()[$rarity]))throw new RuntimeException('Неизвестная редкость.');
                $sort=max(0,min(100000,(int)($_POST['sort_order']??0)));
                $active=isset($_POST['is_active'])?1:0;
                if(mb_strlen($name)<2)throw new RuntimeException('Укажите имя героя.');
                if($cardId>0){
                    $stmt=$pdo->prepare('SELECT * FROM hero_cards WHERE id=?');$stmt->execute([$cardId]);$card=$stmt->fetch();
                    if(!$card)throw new RuntimeException('Карта не найдена.');
                    $faction=(string)$card['faction'];
                }else{
                    $code=strtolower(trim((string)($_POST['code']??'')));
                    if(!preg_match('/^[a-z0-9_]{2,48}$/',$code))throw new RuntimeException('Код карты: 2–48 символов, латиница, цифры и «_».');
                    $faction=(string)($_POST['faction']??'');
                    if(!isset($factions[$faction]))throw new RuntimeException('Выберите фракцию.');
                    $exists=$pdo->prepare('SELECT 1 FROM hero_cards WHERE code=?');$exists->execute([$code]);
                    if($exists->fetchColumn())throw new RuntimeException('Карта с таким кодом уже есть.');
                }
                // Легендарные живут только во фракции легенд: у них нет своей комбинации, игрок выбирает её перед партией.
                if(($faction==='legend')!==($rarity==='legendary'))throw new RuntimeException($faction==='legend'?'Во фракции легенд карты только легендарные.':'Легендарной может быть только карта фракции легенд.');
                if($icon==='')$icon=(string)$factions[$faction]['icon'];
                if($cardId>0){
                    if(!$active&&(int)$card['is_active']===1&&hero_card_active_stakes($pdo,$cardId)>0)throw new RuntimeException('Карта стоит на столе в идущей партии. Выключить её можно после окончания.');
                    $pdo->prepare('UPDATE hero_cards SET name=?,description=?,icon=?,rarity=?,sort_order=?,is_active=? WHERE id=?')->execute([$name,$description,$icon,$rarity,$sort,$active,$cardId]);
                    flash('success','Карта «'.$name.'» сохранена.');
                }else{
                    $pdo->prepare('INSERT INTO hero_cards (code,faction,combo_key,name,rarity,icon,description,sort_order,is_active) VALUES (?,?,?,?,?,?,?,?,?)')
                        ->execute([$code,$faction,$factions[$faction]['combo'],$name,$rarity,$icon,$description,$sort?:9000,$active]);
                    flash('success','Карта «'.$name.'» добавлена. Игроки с полной коллекцией сохраняют титул.');
                }
                redirect(admin_url('hero-cards').'&faction='.rawurlencode($faction).'#catalog');
            }
            if($action==='upload_hero_art'||$action==='delete_hero_art'){
                $stmt=$pdo->prepare('SELECT code,name,faction FROM hero_cards WHERE id=?');$stmt->execute([(int)($_POST['card_id']??0)]);$card=$stmt->fetch();
                if(!$card)throw new RuntimeException('Карта не найдена.');
                if($action==='upload_hero_art'){hero_card_store_art((string)$card['code'],$_FILES['art']??[]);flash('success','Арт для «'.$card['name'].'» загружен.');}
                else{hero_card_delete_art((string)$card['code']);flash('success','Арт «'.$card['name'].'» удалён, на карте снова значок.');}
                redirect(admin_url('hero-cards').'&faction='.rawurlencode((string)$card['faction']).'#catalog');
            }
            $target=admin_find_user($pdo,$heroUserParam);
            if(!$target)throw new RuntimeException('Игрок не найден. Укажите ник или ID.');
            if($action==='hero_give_pack'){hero_admin_give_pack($pdo,(int)$target['id']);flash('success','Пак выдан игроку '.$target['username'].'.');}
            if($action==='hero_give_card'){hero_admin_give_card($pdo,(int)$target['id'],(int)($_POST['card_id']??0));flash('success','Карта выдана игроку '.$target['username'].'.');}
            if($action==='hero_take_card'){hero_admin_take_card($pdo,(int)$target['id'],(int)($_POST['card_id']??0));flash('success','Карта забрана у игрока '.$target['username'].'.');}
            redirect($heroBack.'#player');
        }
        if($action==='save_gift_catalog'){
            $id=(int)($_POST['gift_id']??0);
            $title=mb_substr(trim((string)($_POST['title']??'')),0,80);
            $description=mb_substr(trim((string)($_POST['description']??'')),0,220);
            $icon=preg_replace('/[^a-z0-9_-]/i','',(string)($_POST['icon']??'gift'))?:'gift';
            $price=max(0,(int)($_POST['price_dice']??0));
            $coins=max(0,(int)($_POST['reward_coins']??0));
            $dice=max(0,(int)($_POST['reward_dice']??0));
            $rarity=in_array((string)($_POST['rarity']??''),['common','rare','epic','legendary','mythic'],true)?(string)$_POST['rarity']:'rare';
            $sort=(int)($_POST['sort_order']??100);$active=isset($_POST['is_active'])?1:0;
            if($title==='')throw new RuntimeException('Укажите название подарка.');
            if($id>0)$pdo->prepare('UPDATE friend_gift_catalog SET title=?,description=?,icon=?,price_dice=?,reward_coins=?,reward_dice=?,rarity=?,sort_order=?,is_active=? WHERE id=?')->execute([$title,$description,$icon,$price,$coins,$dice,$rarity,$sort,$active,$id]);
            else $pdo->prepare('INSERT INTO friend_gift_catalog (title,description,icon,price_dice,reward_coins,reward_dice,rarity,sort_order,is_active) VALUES (?,?,?,?,?,?,?,?,?)')->execute([$title,$description,$icon,$price,$coins,$dice,$rarity,$sort,$active]);
            flash('success','Подарок сохранён.');redirect(admin_url('gifts'));
        }
        if($action==='save_league'){
            $id=(int)($_POST['league_id']??0);$key=strtolower(preg_replace('/[^a-z0-9_-]/','',(string)($_POST['league_key']??''))??'');$name=trim((string)($_POST['name']??''));$short=trim((string)($_POST['short_name']??''));$min=max(0,(int)($_POST['min_rating']??0));$icon=mb_substr(trim((string)($_POST['icon']??'III')),0,12);$css=preg_replace('/[^a-z0-9_-]/','',strtolower((string)($_POST['css_class']??'bronze')))?:'bronze';$coins=max(0,(int)($_POST['reward_coins']??0));$dice=max(0,(int)($_POST['reward_dice']??0));$xp=max(0,(int)($_POST['reward_xp']??0));$sort=(int)($_POST['sort_order']??0);$active=isset($_POST['is_active'])?1:0;
            if($key===''||$name===''||$short==='')throw new RuntimeException('Заполните данные лиги.');
            if($id>0)$pdo->prepare('UPDATE league_definitions SET league_key=?,name=?,short_name=?,min_rating=?,icon=?,css_class=?,reward_coins=?,reward_dice=?,reward_xp=?,sort_order=?,is_active=? WHERE id=?')->execute([$key,$name,$short,$min,$icon,$css,$coins,$dice,$xp,$sort,$active,$id]);
            else $pdo->prepare('INSERT INTO league_definitions (league_key,name,short_name,min_rating,icon,css_class,reward_coins,reward_dice,reward_xp,sort_order,is_active) VALUES (?,?,?,?,?,?,?,?,?,?,?)')->execute([$key,$name,$short,$min,$icon,$css,$coins,$dice,$xp,$sort,$active]);
            league_definitions($pdo,true);flash('success','Лига сохранена.');redirect(admin_url('leagues'));
        }
        if($action==='save_tournament'){
            $id=(int)($_POST['tournament_id']??0);
            $title=mb_substr(trim((string)($_POST['title']??'')),0,100);
            $description=mb_substr(trim((string)($_POST['description']??'')),0,255);
            $startsRaw=trim((string)($_POST['starts_at']??''));
            $endsRaw=trim((string)($_POST['ends_at']??''));
            $registrationRaw=trim((string)($_POST['registration_opens_at']??''));
            $starts=strtotime($startsRaw);$ends=$endsRaw!==''?strtotime($endsRaw):false;$registration=$registrationRaw!==''?strtotime($registrationRaw):false;
            if($title===''||$starts===false)throw new RuntimeException('Укажите название и дату старта турнира.');
            if($ends!==false&&$ends<=$starts)throw new RuntimeException('Завершение турнира должно быть позже старта.');
            $status=(string)($_POST['status']??'registration');
            if(!in_array($status,['scheduled','registration','running','finished','cancelled'],true))$status='registration';
            $accent=strtoupper(trim((string)($_POST['accent_color']??'#DDBA68')));
            if(!preg_match('/^#[0-9A-F]{6}$/',$accent))$accent='#DDBA68';
            $values=[
                $title,$description,$registration!==false?date('Y-m-d H:i:s',$registration):null,date('Y-m-d H:i:s',$starts),
                $ends!==false?date('Y-m-d H:i:s',$ends):null,max(5,min(10080,(int)($_POST['notify_before_minutes']??60))),
                max(2,min(10000,(int)($_POST['max_players']??32))),max(0,(int)($_POST['entry_fee']??0)),
                max(0,(int)($_POST['prize_coins']??0)),max(0,(int)($_POST['reward_dice']??0)),$accent,
                isset($_POST['is_featured'])?1:0,max(0,(int)($_POST['min_rating']??0)),$status
            ];
            if($id>0){
                $values[]=$id;
                $pdo->prepare('UPDATE tournaments SET title=?,description=?,registration_opens_at=?,starts_at=?,ends_at=?,notify_before_minutes=?,max_players=?,entry_fee=?,prize_coins=?,reward_dice=?,accent_color=?,is_featured=?,min_rating=?,status=? WHERE id=?')->execute($values);
            }else{
                $pdo->prepare('INSERT INTO tournaments (title,description,registration_opens_at,starts_at,ends_at,notify_before_minutes,max_players,entry_fee,prize_coins,reward_dice,accent_color,is_featured,min_rating,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute($values);
            }
            flash('success','Турнир сохранён.');redirect(admin_url('tournaments'));
        }
        if($action==='cancel_tournament'){
            $id=(int)($_POST['tournament_id']??0);
            $pdo->prepare("UPDATE tournaments SET status='cancelled' WHERE id=?")->execute([$id]);
            flash('success','Турнир отменён.');redirect(admin_url('tournaments'));
        }
        if($action==='save_season_settings'){
            $enabled=isset($_POST['season_enabled'])?'1':'0';
            $months=(string)max(1,min(12,(int)($_POST['season_duration_months']??3)));
            $reset=(string)max(0,min(1000000,(int)($_POST['season_reset_rating']??0)));
            $pattern=mb_substr(trim((string)($_POST['season_name_pattern']??'Сезон {n}')),0,100);
            if($pattern==='')$pattern='Сезон {n}';
            $nextRaw=trim((string)($_POST['season_next_reset_at']??''));
            $next=$nextRaw!==''?strtotime($nextRaw):false;
            if($enabled==='1'&&$next===false)$next=strtotime('+' . $months . ' months');
            admin_save_settings($pdo,[
                'season_enabled'=>$enabled,'season_duration_months'=>$months,'season_reset_rating'=>$reset,
                'season_name_pattern'=>$pattern,'season_next_reset_at'=>$next!==false?date('Y-m-d H:i:s',$next):''
            ]);
            $active=$pdo->query("SELECT id FROM seasons WHERE status='active' ORDER BY id DESC LIMIT 1")->fetchColumn();
            if($active&&$next!==false)$pdo->prepare('UPDATE seasons SET ends_at=?,reset_rating=? WHERE id=?')->execute([date('Y-m-d H:i:s',$next),(int)$reset,(int)$active]);
            flash('success','Настройки сезонов сохранены.');redirect(admin_url('seasons'));
        }
        if($action==='force_season_reset'){
            if(setting('season_enabled','0')!=='1')throw new RuntimeException('Сначала включите сезоны.');
            process_season_rollover(true);
            flash('success','Сезон завершён, рейтинг сброшен и создан новый сезон.');redirect(admin_url('seasons'));
        }
        if($action==='upload_extension'){
            $type=(string)($_POST['extension_type']??'module');
            if(!extension_type_valid($type))throw new RuntimeException('Неизвестный тип расширения.');
            $upload=$_FILES['extension_zip']??[];
            $result=extension_install_from_upload(is_array($upload)?$upload:[],$type,(int)$admin['id']);
            $verb=$result['updated']?'обновлён':'установлен';
            flash('success',extension_type_label($type).' «'.$result['name'].'» '.$verb.'. Для запуска включите расширение.');
            redirect(admin_url($type==='plugin'?'plugins':'modules'));
        }
        if($action==='toggle_extension'){
            $id=(int)($_POST['extension_id']??0);$enabled=isset($_POST['enable_extension']);
            extension_toggle($id,$enabled);
            $type=(string)($_POST['extension_type']??'module');
            flash('success',$enabled?'Расширение включено.':'Расширение выключено.');
            redirect(admin_url($type==='plugin'?'plugins':'modules'));
        }
        if($action==='delete_extension'){
            $id=(int)($_POST['extension_id']??0);$deleted=extension_delete($id);
            $type=(string)$deleted['extension_type'];
            flash('success',extension_type_label($type).' «'.(string)$deleted['name'].'» удалён вместе с файлами.');
            redirect(admin_url($type==='plugin'?'plugins':'modules'));
        }
        if($action==='cancel_room'){
            $roomId=(int)($_POST['room_id']??0);$pdo->beginTransaction();$stmt=$pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');$stmt->execute([$roomId]);$room=$stmt->fetch();if(!$room)throw new RuntimeException('Стол не найден.');if($room['status']==='playing')finish_room_cancelled($pdo,$roomId);elseif($room['status']==='waiting'){$pdo->prepare("UPDATE game_rooms SET status='cancelled',finished_at=NOW() WHERE id=?")->execute([$roomId]);hero_stake_release($pdo,$roomId);}$pdo->commit();flash('success','Стол закрыт.');redirect(admin_url('rooms'));
        }
    }catch(Throwable $e){if(isset($pdo)&&$pdo instanceof PDO&&$pdo->inTransaction())$pdo->rollBack();$error=$e->getMessage();admin_audit_fail((int)$auditId,$error);}
}
$stats=['users'=>(int)db()->query('SELECT COUNT(*) FROM users')->fetchColumn(),'online'=>(int)db()->query("SELECT COUNT(*) FROM users WHERE last_seen>=DATE_SUB(NOW(),INTERVAL 5 MINUTE)")->fetchColumn(),'games'=>(int)db()->query("SELECT COUNT(*) FROM game_rooms WHERE status='finished'")->fetchColumn(),'active'=>(int)db()->query("SELECT COUNT(*) FROM game_rooms WHERE status IN ('waiting','playing')")->fetchColumn()];
render_legacy_header('Админ-панель');
?>
<div class="admin-layout admin-v7">
<aside class="panel admin-sidebar"><div class="admin-sidebar-brand"><?= game_icon('admin') ?><div><small>PRIVATE CONTROL</small><h2>Управление</h2></div></div>
<?php foreach(['dashboard'=>['rating','Обзор'],'users'=>['users','Пользователи'],'rooms'=>['table','Игровые столы'],'tournaments'=>['trophy','Турниры'],'payments'=>['payments','Платежи и пакеты'],'missions'=>['missions','Ежедневные задания'],'header'=>['palette','Шапка игры'],'colors'=>['palette','Эффекты ников'],'dice-skins'=>['dice','Скины костей'],'gifts'=>['gift','Подарки'],'hero-cards'=>['cards','Карточки героев'],'leagues'=>['league','Лиги и награды'],'seasons'=>['rating','Сезоны'],'modules'=>['modules','Модули'],'plugins'=>['plugins','Плагины'],'system'=>['shield','Система и защита'],'settings'=>['settings','Настройки']] as$key=>$item): ?><a class="<?= $section===$key?'active':'' ?>" href="?section=<?= e($key) ?>"><?= game_icon($item[0]) ?><span><?= e($item[1]) ?></span></a><?php endforeach; ?><a href="<?= e(app_url('/lobby.php')) ?>"><?= game_icon('arrow') ?><span>Вернуться в игру</span></a></aside>
<section class="admin-content"><?php if($error): ?><div class="alert alert-error"><?= e($error) ?></div><?php endif; ?>
<?php if($section==='dashboard'): ?>
<div class="section-head"><div><span class="eyebrow">Администрирование</span><h1>Центр управления Poker Wars</h1></div></div><div class="stats-grid admin-stats"><article><span>Пользователи</span><b><?= $stats['users'] ?></b></article><article><span>Онлайн</span><b><?= $stats['online'] ?></b></article><article><span>Завершено партий</span><b><?= $stats['games'] ?></b></article><article><span>Активные столы</span><b><?= $stats['active'] ?></b></article></div><div class="panel admin-command-banner"><span><?= game_icon('lock') ?></span><div><small>SECURE OPERATIONS</small><h2>Панель защищена секретным маршрутом</h2><p>Управляйте платежами, экономикой, заданиями, игроками и внешним видом из одного закрытого центра.</p></div></div>
<?php elseif($section==='users'): $users=db()->query('SELECT * FROM users ORDER BY id DESC LIMIT 200')->fetchAll(); ?>
<div class="section-head"><div><span class="eyebrow">Аккаунты и модерация</span><h1>Пользователи</h1><p>Баланс, блокировки, предупреждения и временное отключение чата.</p></div></div><div class="admin-user-grid"><?php foreach($users as$row): $mute=chat_mute_status($row); ?><article class="panel admin-user-card"><div class="admin-user-head"><span><?= game_icon('profile') ?></span><div><b>#<?= (int)$row['id'] ?> <?= e((string)$row['username']) ?></b><small><?= e((string)$row['email']) ?> · предупреждений: <?= (int)($row['chat_warning_count']??0) ?></small></div><i class="status-pill <?= $mute['active']?'status-playing':'status-waiting' ?>"><?= $mute['active']?'Чат заглушён':'Чат активен' ?></i></div><form method="post" class="compact-form"><?= csrf_field() ?><input type="hidden" name="action" value="update_user"><input type="hidden" name="user_id" value="<?= (int)$row['id'] ?>"><div class="form-row"><label>Монеты<input name="coins" type="number" min="0" value="<?= (int)$row['coins'] ?>"></label><label>Кости<input name="dice_currency" type="number" min="0" value="<?= (int)$row['dice_currency'] ?>"></label></div><div class="form-row"><label class="check-inline"><input name="is_admin" type="checkbox" <?= (int)$row['is_admin']?'checked':'' ?>> администратор</label><label class="check-inline"><input name="is_banned" type="checkbox" <?= (int)$row['is_banned']?'checked':'' ?>> заблокирован</label></div><button class="btn btn-secondary btn-wide">Сохранить аккаунт</button></form><form method="post" class="moderation-form"><?= csrf_field() ?><input type="hidden" name="action" value="moderate_chat"><input type="hidden" name="user_id" value="<?= (int)$row['id'] ?>"><label>Сообщение модератора<input name="moderation_message" maxlength="255" value="Нарушение правил общения."></label><div class="form-row"><label>Действие<select name="moderation_mode"><option value="warning">Предупреждение</option><option value="mute">Заглушить чат</option><option value="unmute">Снять ограничение</option></select></label><label>Минут<input name="mute_minutes" type="number" min="1" max="43200" value="60"></label></div><button class="btn btn-danger btn-wide">Применить модерацию</button></form></article><?php endforeach; ?></div>
<?php elseif($section==='rooms'): $rooms=db()->query("SELECT gr.*,u.username,(SELECT COUNT(*) FROM game_players gp WHERE gp.room_id=gr.id AND gp.left_at IS NULL) players FROM game_rooms gr JOIN users u ON u.id=gr.creator_id ORDER BY gr.id DESC LIMIT 150")->fetchAll(); ?>
<div class="section-head"><div><span class="eyebrow">Игровой процесс</span><h1>Столы</h1></div></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Стол</th><th>Создатель</th><th>Игроки</th><th>Раунды</th><th>Ставка</th><th>Статус</th><th></th></tr></thead><tbody><?php foreach($rooms as$row): ?><tr><td>#<?= (int)$row['id'] ?> <b><?= e((string)$row['name']) ?></b></td><td><?= e((string)$row['username']) ?></td><td><?= (int)$row['players'] ?>/<?= (int)$row['max_players'] ?></td><td><?= (int)$row['total_rounds'] ?></td><td><?= number_format((int)$row['entry_fee'],0,',',' ') ?></td><td><?= e((string)$row['status']) ?></td><td><?php if(in_array($row['status'],['waiting','playing'],true)): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="cancel_room"><input type="hidden" name="room_id" value="<?= (int)$row['id'] ?>"><button class="btn btn-danger btn-small">Закрыть</button></form><?php endif; ?></td></tr><?php endforeach; ?></tbody></table></div>
<?php elseif($section==='payments'): $packages=db()->query('SELECT * FROM payment_packages ORDER BY sort_order,id')->fetchAll();$coinPacks=db()->query('SELECT * FROM coin_packages ORDER BY sort_order,id')->fetchAll();$orders=db()->query('SELECT po.*,u.username,pp.title FROM payment_orders po JOIN users u ON u.id=po.user_id JOIN payment_packages pp ON pp.id=po.package_id ORDER BY po.id DESC LIMIT 100')->fetchAll(); ?>
<div class="section-head"><div><span class="eyebrow">Монетизация</span><h1>Наборы костей и монет</h1></div></div><h2>Кости за рубли</h2><div class="package-admin-grid"><?php foreach(array_merge($packages,[['id'=>0,'title'=>'','dice_amount'=>100,'price_rub'=>99,'bonus_percent'=>0,'is_active'=>1]])as$pack): ?><form method="post" class="panel compact-form"><?= csrf_field() ?><input type="hidden" name="action" value="save_package"><input type="hidden" name="package_id" value="<?= (int)$pack['id'] ?>"><h3><?= (int)$pack['id']?e((string)$pack['title']):'Новый набор костей' ?></h3><label>Название<input name="title" value="<?= e((string)$pack['title']) ?>" required></label><div class="form-row"><label>Кости<input name="dice_amount" type="number" min="1" value="<?= (int)$pack['dice_amount'] ?>"></label><label>Цена ₽<input name="price_rub" type="number" min="1" step="0.01" value="<?= e((string)$pack['price_rub']) ?>"></label></div><label>Бонус %<input name="bonus_percent" type="number" min="0" max="100" value="<?= (int)$pack['bonus_percent'] ?>"></label><label class="check-inline"><input type="checkbox" name="is_active" <?= (int)$pack['is_active']?'checked':'' ?>> активен</label><button class="btn btn-primary btn-wide">Сохранить</button></form><?php endforeach; ?></div><h2>Монеты за кости</h2><div class="package-admin-grid"><?php foreach(array_merge($coinPacks,[['id'=>0,'title'=>'','coins_amount'=>10000,'price_dice'=>100,'bonus_percent'=>0,'badge'=>'NEW','is_active'=>1]])as$pack): ?><form method="post" class="panel compact-form"><?= csrf_field() ?><input type="hidden" name="action" value="save_coin_package"><input type="hidden" name="coin_package_id" value="<?= (int)$pack['id'] ?>"><h3><?= (int)$pack['id']?e((string)$pack['title']):'Новый набор монет' ?></h3><label>Название<input name="title" value="<?= e((string)$pack['title']) ?>" required></label><div class="form-row"><label>Монеты<input name="coins_amount" type="number" min="1" value="<?= (int)$pack['coins_amount'] ?>"></label><label>Цена в костях<input name="price_dice" type="number" min="1" value="<?= (int)$pack['price_dice'] ?>"></label></div><div class="form-row"><label>Бонус %<input name="bonus_percent" type="number" min="0" max="200" value="<?= (int)$pack['bonus_percent'] ?>"></label><label>Метка<input name="badge" value="<?= e((string)$pack['badge']) ?>"></label></div><label class="check-inline"><input type="checkbox" name="is_active" <?= (int)$pack['is_active']?'checked':'' ?>> активен</label><button class="btn btn-primary btn-wide">Сохранить</button></form><?php endforeach; ?></div><h2>Заказы</h2><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Заказ</th><th>Игрок</th><th>Пакет</th><th>Провайдер</th><th>Сумма</th><th>Статус</th><th></th></tr></thead><tbody><?php foreach($orders as$order): ?><tr><td><?= e((string)$order['order_no']) ?></td><td><?= e((string)$order['username']) ?></td><td><?= e((string)$order['title']) ?></td><td><?= e(payment_provider_label((string)$order['provider'])) ?></td><td><?= e((string)$order['amount_rub']) ?> ₽</td><td><?= e((string)$order['status']) ?></td><td><?php if($order['status']!=='paid'): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="mark_order_paid"><input type="hidden" name="order_id" value="<?= (int)$order['id'] ?>"><button class="btn btn-primary btn-small">Оплачен</button></form><?php endif; ?></td></tr><?php endforeach; ?></tbody></table></div>
<?php elseif($section==='missions'): $tasks=db()->query('SELECT * FROM daily_tasks ORDER BY sort_order,id')->fetchAll();$new=['id'=>0,'task_key'=>'','task_type'=>'play_games','title'=>'','description'=>'','target_value'=>1,'reward_coins'=>500,'reward_dice'=>0,'icon'=>'dice','sort_order'=>100,'is_active'=>1]; ?>
<div class="section-head"><div><span class="eyebrow">Обновление в 00:00</span><h1>Ежедневные задания</h1><p>Прогресс и возможность получить награду автоматически обнуляются по новой календарной дате.</p></div></div><div class="mission-admin-grid"><?php foreach(array_merge($tasks,[$new])as$task): ?><form method="post" class="panel compact-form mission-admin-card"><?= csrf_field() ?><input type="hidden" name="action" value="save_daily_task"><input type="hidden" name="task_id" value="<?= (int)$task['id'] ?>"><div class="mission-admin-preview"><?= game_icon((string)$task['icon']) ?><div><small><?= (int)$task['id']?'Задание #'.(int)$task['id']:'Новое задание' ?></small><b><?= e((string)($task['title']?:'Название задания')) ?></b></div></div><div class="form-row"><label>Ключ<input name="task_key" value="<?= e((string)$task['task_key']) ?>" required></label><label>Тип<select name="task_type"><?php foreach(['play_games'=>'Сыграть партии','win_games'=>'Победить','chat_messages'=>'Сообщения в чате','send_gifts'=>'Отправить подарки','score_points'=>'Набрать очки']as$k=>$v): ?><option value="<?= e($k) ?>" <?= $task['task_type']===$k?'selected':'' ?>><?= e($v) ?></option><?php endforeach; ?></select></label></div><label>Название<input name="title" value="<?= e((string)$task['title']) ?>" required></label><label>Описание<textarea name="description" rows="2"><?= e((string)$task['description']) ?></textarea></label><div class="form-row three-cols"><label>Цель<input name="target_value" type="number" min="1" value="<?= (int)$task['target_value'] ?>"></label><label>Монеты<input name="reward_coins" type="number" min="0" value="<?= (int)$task['reward_coins'] ?>"></label><label>Кости<input name="reward_dice" type="number" min="0" value="<?= (int)$task['reward_dice'] ?>"></label></div><div class="form-row"><label>Иконка<input name="icon" value="<?= e((string)$task['icon']) ?>"></label><label>Порядок<input name="sort_order" type="number" value="<?= (int)$task['sort_order'] ?>"></label></div><label class="check-inline"><input type="checkbox" name="is_active" <?= (int)$task['is_active']?'checked':'' ?>> активно</label><button class="btn btn-primary btn-wide">Сохранить</button></form><?php endforeach; ?></div>
<?php elseif($section==='header'): ?>
<div class="section-head"><div><span class="eyebrow">Визуальная система</span><h1>Редактор шапки игры</h1><p>Название, подзаголовок, клубное объявление и фирменные цвета.</p></div></div><form method="post" class="panel settings-form header-editor"><?= csrf_field() ?><input type="hidden" name="action" value="save_header"><div class="header-live-preview" style="--preview-a:<?= e((string)setting('header_accent','#DDBA68')) ?>;--preview-b:<?= e((string)setting('header_accent_secondary','#2CD9A8')) ?>"><span><?= game_icon('dice') ?></span><div><b><?= e((string)setting('header_brand_title','Poker Wars')) ?></b><small><?= e((string)setting('header_brand_subtitle','PRIVATE DICE CLUB')) ?></small></div><em><?= e((string)setting('header_announcement','Клубное объявление')) ?></em></div><div class="form-row"><label>Название бренда<input name="header_brand_title" maxlength="40" value="<?= e((string)setting('header_brand_title','Poker Wars')) ?>"></label><label>Подзаголовок<input name="header_brand_subtitle" maxlength="60" value="<?= e((string)setting('header_brand_subtitle','PRIVATE DICE CLUB')) ?>"></label></div><label>Объявление в шапке<input name="header_announcement" maxlength="120" value="<?= e((string)setting('header_announcement','')) ?>" placeholder="Турнир сегодня в 21:00"></label><label>Ссылка объявления<input name="header_announcement_url" maxlength="255" value="<?= e((string)setting('header_announcement_url','')) ?>" placeholder="/tournaments.php"></label><div class="form-row"><label>Золотой акцент<input name="header_accent" value="<?= e((string)setting('header_accent','#DDBA68')) ?>" pattern="#[0-9A-Fa-f]{6}"></label><label>Дополнительный акцент<input name="header_accent_secondary" value="<?= e((string)setting('header_accent_secondary','#2CD9A8')) ?>" pattern="#[0-9A-Fa-f]{6}"></label></div><div class="form-row"><label class="check-card"><input type="checkbox" name="header_show_wallets" <?= setting('header_show_wallets','1')==='1'?'checked':'' ?>><span><b>Кошельки</b><small>Показывать монеты и кости</small></span></label><label class="check-card"><input type="checkbox" name="header_show_profile" <?= setting('header_show_profile','1')==='1'?'checked':'' ?>><span><b>Профиль</b><small>Показывать карточку игрока</small></span></label></div><button class="btn btn-primary">Сохранить шапку</button></form>
<?php elseif($section==='colors'): $colors=db()->query('SELECT * FROM nickname_colors ORDER BY sort_order,id')->fetchAll();$new=['id'=>0,'name'=>'','description'=>'','badge'=>'NEW','hex_color'=>'#FFF1A8','secondary_color'=>'#D99A2B','tertiary_color'=>'#FFF8D1','effect'=>'gold','price_dice'=>500,'rarity'=>'rare','sort_order'=>100,'is_active'=>1];$effects=['solid','gold','gradient','neon','aurora','fire','ice','galaxy','toxic','hologram','rainbow','royal','plasma','shadow','void','cyber','crystal','blood','electric','celestial','prism','magma','frostfire','emerald']; ?>
<div class="section-head"><div><span class="eyebrow">Премиальная косметика</span><h1>Эффекты ников</h1></div></div><div class="package-admin-grid color-admin-grid"><?php foreach(array_merge([$new],$colors)as$color): ?><form method="post" class="panel compact-form"><?= csrf_field() ?><input type="hidden" name="action" value="save_nickname_color"><input type="hidden" name="color_id" value="<?= (int)$color['id'] ?>"><div class="admin-color-preview" style="<?= e(nickname_style_vars(catalog_nickname_style($color))) ?>"><b class="<?= e(nickname_style_class(catalog_nickname_style($color))) ?>">PokerMaster</b></div><label>Название<input name="name" value="<?= e((string)$color['name']) ?>" required></label><label>Описание<textarea name="description" rows="2"><?= e((string)$color['description']) ?></textarea></label><div class="form-row"><label>Метка<input name="badge" value="<?= e((string)$color['badge']) ?>"></label><label>Эффект<select name="effect"><?php foreach($effects as$fx): ?><option value="<?= e($fx) ?>" <?= $color['effect']===$fx?'selected':'' ?>><?= e($fx) ?></option><?php endforeach; ?></select></label></div><div class="form-row three-cols"><label>Цвет 1<input name="hex_color" value="<?= e((string)$color['hex_color']) ?>"></label><label>Цвет 2<input name="secondary_color" value="<?= e((string)$color['secondary_color']) ?>"></label><label>Цвет 3<input name="tertiary_color" value="<?= e((string)$color['tertiary_color']) ?>"></label></div><div class="form-row"><label>Цена<input name="price_dice" type="number" min="0" value="<?= (int)$color['price_dice'] ?>"></label><label>Порядок<input name="sort_order" type="number" value="<?= (int)$color['sort_order'] ?>"></label></div><label>Редкость<select name="rarity"><?php foreach(['common','rare','epic','legendary','mythic']as$r): ?><option value="<?= e($r) ?>" <?= $color['rarity']===$r?'selected':'' ?>><?= e($r) ?></option><?php endforeach; ?></select></label><label class="check-inline"><input type="checkbox" name="is_active" <?= (int)$color['is_active']?'checked':'' ?>> доступен</label><button class="btn btn-primary btn-wide">Сохранить</button></form><?php endforeach; ?></div>
<?php elseif($section==='dice-skins'): $skins=db()->query('SELECT * FROM dice_skins ORDER BY sort_order,id')->fetchAll();$blankSkin=['id'=>0,'slug'=>'','name'=>'','description'=>'','face_color'=>'#F3E8C9','pip_color'=>'#17130E','edge_color'=>'#C7A45A','glow_color'=>'#DDBA68','material'=>'classic','price_dice'=>500,'rarity'=>'rare','sort_order'=>100,'is_active'=>1]; ?>
<div class="section-head"><div><span class="eyebrow">Коллекционная косметика</span><h1>Скины костей</h1><p>Добавляйте визуальные наборы, задавайте материал, четыре фирменных цвета, стоимость и редкость.</p></div></div>
<div class="pw-admin-dice-grid"><?php foreach(array_merge([$blankSkin],$skins) as $skin): $preview=catalog_dice_skin($skin); ?><form method="post" class="panel compact-form pw-admin-dice-card"><?= csrf_field() ?><input type="hidden" name="action" value="save_dice_skin"><input type="hidden" name="dice_skin_id" value="<?= (int)$skin['id'] ?>"><div class="pw-admin-dice-preview" style="<?= e(dice_skin_vars($preview)) ?>"><?= dice_skin_preview_html($preview) ?><div><small><?= (int)$skin['id']?'Скин #'.(int)$skin['id']:'Новый скин' ?></small><b><?= e((string)($skin['name']?:'Название скина')) ?></b></div></div><div class="form-row"><label>Ключ<input name="slug" value="<?= e((string)$skin['slug']) ?>" required></label><label>Название<input name="name" value="<?= e((string)$skin['name']) ?>" required></label></div><label>Описание<textarea name="description" rows="2"><?= e((string)$skin['description']) ?></textarea></label><label>Метка витрины<input name="badge" maxlength="40" value="<?= e((string)$skin['badge']) ?>" placeholder="PREMIUM"></label><div class="form-row four-cols"><label>Грани<input name="face_color" value="<?= e((string)$skin['face_color']) ?>"></label><label>Точки<input name="pip_color" value="<?= e((string)$skin['pip_color']) ?>"></label><label>Кромка<input name="edge_color" value="<?= e((string)$skin['edge_color']) ?>"></label><label>Свечение<input name="glow_color" value="<?= e((string)$skin['glow_color']) ?>"></label></div><div class="form-row three-cols"><label>Материал<select name="material"><?php foreach(['classic','emerald','gold','obsidian','ruby','amethyst','sapphire','frost','magma','galaxy'] as $material): ?><option value="<?= e($material) ?>" <?= $skin['material']===$material?'selected':'' ?>><?= e($material) ?></option><?php endforeach; ?></select></label><label>Цена в костях<input type="number" min="0" name="price_dice" value="<?= (int)$skin['price_dice'] ?>"></label><label>Редкость<select name="rarity"><?php foreach(['common','rare','epic','legendary','mythic'] as $rarity): ?><option value="<?= e($rarity) ?>" <?= $skin['rarity']===$rarity?'selected':'' ?>><?= e($rarity) ?></option><?php endforeach; ?></select></label></div><label>Порядок<input type="number" name="sort_order" value="<?= (int)$skin['sort_order'] ?>"></label><label class="check-inline"><input type="checkbox" name="is_active" <?= (int)$skin['is_active']?'checked':'' ?>> доступен игрокам</label><button class="btn btn-primary btn-wide">Сохранить скин</button></form><?php endforeach; ?></div>
<?php elseif($section==='gifts'): $gifts=db()->query('SELECT * FROM friend_gift_catalog ORDER BY sort_order,id')->fetchAll();$blankGift=['id'=>0,'title'=>'','description'=>'','icon'=>'gift','price_dice'=>50,'reward_coins'=>500,'reward_dice'=>0,'rarity'=>'rare','sort_order'=>100,'is_active'=>1]; ?>
<div class="section-head"><div><span class="eyebrow">Социальная экономика</span><h1>Подарки друзьям</h1><p>Настраивайте безопасные подарки с фиксированной ценой и заранее заданной наградой.</p></div></div>
<div class="pw-admin-gift-grid"><?php foreach(array_merge([$blankGift],$gifts) as $gift): ?><form method="post" class="panel compact-form pw-admin-gift-card"><?= csrf_field() ?><input type="hidden" name="action" value="save_gift_catalog"><input type="hidden" name="gift_id" value="<?= (int)$gift['id'] ?>"><div class="pw-admin-gift-preview"><?= game_icon((string)($gift['icon']?:'gift')) ?><div><small><?= (int)$gift['id']?'Подарок #'.(int)$gift['id']:'Новый подарок' ?></small><b><?= e((string)($gift['title']?:'Название подарка')) ?></b></div></div><label>Название<input name="title" value="<?= e((string)$gift['title']) ?>" required></label><label>Описание<textarea name="description" rows="2"><?= e((string)$gift['description']) ?></textarea></label><div class="form-row"><label>Иконка<input name="icon" value="<?= e((string)$gift['icon']) ?>"></label><label>Цена в костях<input type="number" min="0" name="price_dice" value="<?= (int)$gift['price_dice'] ?>"></label></div><div class="form-row"><label>Монеты получателю<input type="number" min="0" name="reward_coins" value="<?= (int)$gift['reward_coins'] ?>"></label><label>Кости получателю<input type="number" min="0" name="reward_dice" value="<?= (int)$gift['reward_dice'] ?>"></label></div><label>Редкость<select name="rarity"><?php foreach(['common','rare','epic','legendary','mythic'] as $rarity): ?><option value="<?= e($rarity) ?>" <?= $gift['rarity']===$rarity?'selected':'' ?>><?= e($rarity) ?></option><?php endforeach; ?></select></label><label>Порядок<input type="number" name="sort_order" value="<?= (int)$gift['sort_order'] ?>"></label><label class="check-inline"><input type="checkbox" name="is_active" <?= (int)$gift['is_active']?'checked':'' ?>> доступен</label><button class="btn btn-primary btn-wide">Сохранить подарок</button></form><?php endforeach; ?></div>
<?php elseif($section==='hero-cards'):
    $pdo=db();hero_sync_catalog($pdo);
    $heroStats=hero_admin_stats($pdo);$factions=hero_factions();$rarityMeta=hero_rarity_meta();$catalog=classic_category_catalog();
    $factionFilter=(string)($_GET['faction']??'');if(!isset($factions[$factionFilter]))$factionFilter='';
    $allCards=$pdo->query('SELECT * FROM hero_cards ORDER BY sort_order,id')->fetchAll();
    $activeCards=hero_cards_all($pdo,true);
    $owners=[];foreach($pdo->query('SELECT card_id,COUNT(*) c FROM user_hero_cards GROUP BY card_id') as $row)$owners[(int)$row['card_id']]=(int)$row['c'];
    $heroUserQuery=trim((string)($_GET['hero_user']??($_POST['hero_user']??'')));
    $heroUser=$heroUserQuery!==''?admin_find_user($pdo,$heroUserQuery):null;
    $heroUserCards=$heroUser?hero_user_cards($pdo,(int)$heroUser['id']):[];
    $heroUserLog=[];$heroUserPack=null;
    if($heroUser){
        $stmt=$pdo->prepare('SELECT l.*,hc.name card_name,u.username other_name FROM hero_card_log l LEFT JOIN hero_cards hc ON hc.id=l.card_id LEFT JOIN users u ON u.id=l.other_user_id WHERE l.user_id=? ORDER BY l.id DESC LIMIT 40');
        $stmt->execute([(int)$heroUser['id']]);$heroUserLog=$stmt->fetchAll();
        $stmt=$pdo->prepare('SELECT * FROM hero_packs WHERE user_id=? ORDER BY id DESC LIMIT 1');$stmt->execute([(int)$heroUser['id']]);$heroUserPack=$stmt->fetch()?:null;
    }
    $cardsById=[];foreach($allCards as $c)$cardsById[(int)$c['id']]=$c;
?>
<div class="section-head"><div><span class="eyebrow">Коллекция и ставки</span><h1>Карточки героев</h1><p>Баланс удачи и паков, справочник карт, арт и выдача карт игрокам.</p></div></div>
<?php if(!hero_cards_enabled()): ?><div class="alert alert-error">Карточки выключены: паки не выдаются, столы на карту создать нельзя. Уже идущие партии доигрываются, карты у игроков сохраняются.</div><?php endif; ?>
<div class="stats-grid admin-stats hca-stats">
    <article><span>Карт у игроков</span><b><?= $heroStats['owned'] ?></b></article>
    <article><span>Коллекционеров</span><b><?= $heroStats['players'] ?></b></article>
    <article><span>Паков открыто</span><b><?= $heroStats['packs_opened'] ?></b></article>
    <article><span>Паков ждут</span><b><?= $heroStats['packs_waiting'] ?></b></article>
    <article><span>Партий на карты</span><b><?= $heroStats['games'] ?></b></article>
    <article><span>Ставок сейчас</span><b><?= $heroStats['stakes_active'] ?></b></article>
    <article><span>Сгорело дублей</span><b><?= $heroStats['burned'] ?></b></article>
    <article><span>Полных коллекций</span><b><?= $heroStats['collectors'] ?></b></article>
</div>

<div class="hca-top">
<form method="post" class="panel compact-form hca-settings"><?= csrf_field() ?><input type="hidden" name="action" value="save_hero_settings">
    <h2>Баланс</h2>
    <label class="check-inline"><input type="checkbox" name="hero_cards_enabled" value="1" <?= hero_cards_enabled()?'checked':'' ?>> Карточки включены</label>
    <div class="form-row"><label>Карт в паке<input type="number" name="hero_pack_size" min="3" max="10" value="<?= hero_pack_size() ?>"></label><label>Пак раз в, дней<input type="number" name="hero_pack_interval_days" min="1" max="60" value="<?= hero_pack_interval_days() ?>"></label></div>
    <div class="form-row"><label>Редкая гарантирована каждый N-й пак<input type="number" name="hero_pack_pity" min="0" max="20" value="<?= hero_setting('hero_pack_pity') ?>"><small>0 — без гарантии</small></label><label>Потолок удачи, %<input type="number" name="hero_luck_cap" min="5" max="90" value="<?= hero_luck_cap() ?>"></label></div>
    <table class="hca-balance">
        <thead><tr><th>Редкость</th><th>Шанс в паке, вес</th><th>Удача, если поставлена, %</th><th>Вклад из коллекции, %</th></tr></thead>
        <tbody>
        <?php $weightSum=0;foreach($rarityMeta as $m)$weightSum+=$m['weight'];foreach($rarityMeta as $r=>$m): ?>
        <tr><th><?= e($m['name']) ?><small><?= $weightSum>0?round($m['weight']*100/$weightSum,1):0 ?>% карт</small></th>
            <td><input type="number" name="hero_weight_<?= e($r) ?>" min="0" max="1000" value="<?= (int)$m['weight'] ?>"></td>
            <td><input type="number" name="hero_base_<?= e($r) ?>" min="0" max="90" value="<?= (int)$m['base'] ?>"></td>
            <td><?php if($r==='legendary'): ?><input type="number" name="hero_legend_bonus" min="0" max="20" value="<?= hero_setting('hero_legend_bonus') ?>" title="Каждая легендарная в коллекции добавляет к любой ставке"><?php else: ?><input type="number" name="hero_support_<?= e($r) ?>" min="0" max="40" value="<?= (int)$m['support'] ?>"><?php endif; ?></td></tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    <p class="hca-note">Удача = поставленная карта + до трёх лучших карт той же фракции из коллекции + каждая легендарная в коллекции (строка «Легендарная», последний столбец). Не выше потолка. Изменения действуют на новые ставки; уже поставленные карты доигрывают со своим шансом.</p>
    <button class="btn btn-primary btn-wide">Сохранить баланс</button>
</form>

<section class="panel hca-player" id="player">
    <h2>Игрок</h2>
    <form method="get" class="hca-search"><input type="hidden" name="section" value="hero-cards"><input name="hero_user" placeholder="Ник или ID" value="<?= e($heroUserQuery) ?>"><button class="btn">Найти</button></form>
    <?php if($heroUserQuery!==''&&!$heroUser): ?><p class="hca-note">Игрок «<?= e($heroUserQuery) ?>» не найден.</p>
    <?php elseif($heroUser): ?>
        <div class="hca-player-head"><b><?= e((string)$heroUser['username']) ?></b> <small>ID <?= (int)$heroUser['id'] ?></small>
            <span><?= count(array_intersect_key($heroUserCards,$activeCards)) ?> / <?= count($activeCards) ?> карт</span>
            <?php if(!empty($heroUser['hero_collector_at'])): ?><span class="collector-title">Коллекционер</span><?php endif; ?></div>
        <p class="hca-note">Пак: <?php if(!$heroUserPack): ?>ещё не выдавался<?php elseif($heroUserPack['opened_at']===null): ?>лежит неоткрытый с <?= e(date('d.m H:i',strtotime((string)$heroUserPack['issued_at']))) ?><?php else: ?>открыт <?= e(date('d.m H:i',strtotime((string)$heroUserPack['opened_at']))) ?>, следующий <?= e(date('d.m H:i',strtotime((string)$heroUserPack['issued_at'])+hero_pack_interval_days()*86400)) ?><?php endif; ?></p>
        <div class="hca-player-actions">
            <form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="hero_give_pack"><input type="hidden" name="hero_user" value="<?= (int)$heroUser['id'] ?>"><button class="btn" <?= $heroUserPack&&$heroUserPack['opened_at']===null?'disabled title="Неоткрытый пак уже есть"':'' ?>>Выдать пак сейчас</button></form>
            <form method="post" class="hca-give"><?= csrf_field() ?><input type="hidden" name="action" value="hero_give_card"><input type="hidden" name="hero_user" value="<?= (int)$heroUser['id'] ?>">
                <select name="card_id" required><option value="">Выдать карту…</option><?php foreach($factions as $fk=>$f): ?><optgroup label="<?= e($f['name']) ?>"><?php foreach($activeCards as $c): if($c['faction']!==$fk||isset($heroUserCards[(int)$c['id']]))continue; ?><option value="<?= (int)$c['id'] ?>"><?= e($c['name'].' · '.hero_rarity_name((string)$c['rarity'])) ?></option><?php endforeach; ?></optgroup><?php endforeach; ?></select>
                <button class="btn btn-primary">Выдать</button></form>
        </div>
        <?php if($heroUserCards): ?>
        <div class="hca-owned">
            <?php foreach($heroUserCards as $cid=>$row): $c=$cardsById[$cid]??null;if(!$c)continue; ?>
            <form method="post" class="hca-owned-item"><?= csrf_field() ?><input type="hidden" name="action" value="hero_take_card"><input type="hidden" name="hero_user" value="<?= (int)$heroUser['id'] ?>"><input type="hidden" name="card_id" value="<?= (int)$cid ?>">
                <span class="hca-dot hca-<?= e((string)$c['rarity']) ?>"></span><span><?= e((string)$c['icon'].' '.$c['name']) ?><?= (int)$c['is_active']?'':' <i>(выключена)</i>' ?><?= $row['staked_room_id']!==null?' <i>· на столе #'.(int)$row['staked_room_id'].'</i>':'' ?></span>
                <?php if($row['staked_room_id']===null): ?><button class="hca-x" title="Забрать карту" data-confirm="Забрать карту «<?= e((string)$c['name']) ?>»?">✕</button><?php endif; ?>
            </form>
            <?php endforeach; ?>
        </div>
        <?php else: ?><p class="hca-note">Карт пока нет.</p><?php endif; ?>
        <?php if($heroUserLog): ?>
        <details class="hca-log"><summary>Движение карт (последние <?= count($heroUserLog) ?>)</summary>
            <table class="admin-table"><tbody><?php foreach($heroUserLog as $l): ?><tr><td><?= e(date('d.m H:i',strtotime((string)$l['created_at']))) ?></td><td><?= e(hero_log_action_name((string)$l['action'])) ?></td><td><?= e((string)($l['card_name']??'#'.$l['card_id'])) ?></td><td><?= $l['room_id']?'стол #'.(int)$l['room_id']:'' ?><?= $l['other_name']?' · '.e((string)$l['other_name']):'' ?></td></tr><?php endforeach; ?></tbody></table>
        </details>
        <?php endif; ?>
    <?php else: ?><p class="hca-note">Найдите игрока, чтобы выдать пак или карту, забрать карту или посмотреть историю его карт.</p><?php endif; ?>
</section>
</div>

<section id="catalog">
<div class="section-head compact"><div><span class="eyebrow">Справочник</span><h2>Карты (<?= count($activeCards) ?> активных из <?= count($allCards) ?>)</h2><p>Арт: квадрат или 3:4, от 200×200, WebP/PNG/JPEG до 3 МБ. Без надписей — имя и комбинацию карта рисует сама.</p></div></div>
<nav class="hca-filter"><a class="<?= $factionFilter===''?'is-active':'' ?>" href="<?= e(admin_url('hero-cards')) ?>#catalog">Все</a><?php foreach($factions as $fk=>$f): $n=count(array_filter($allCards,static fn($c)=>$c['faction']===$fk)); ?><a class="<?= $factionFilter===$fk?'is-active':'' ?>" href="<?= e(admin_url('hero-cards').'&faction='.$fk) ?>#catalog"><?= e($f['icon'].' '.$f['name']) ?> <small><?= $n ?></small></a><?php endforeach; ?></nav>
<div class="hca-grid">
    <details class="panel hca-card hca-new"><summary><b>＋ Новая карта</b><small>Появится в паках сразу после сохранения</small></summary>
    <form method="post" class="compact-form"><?= csrf_field() ?><input type="hidden" name="action" value="save_hero_card"><input type="hidden" name="card_id" value="0">
        <div class="form-row"><label>Код<input name="code" pattern="[a-z0-9_]{2,48}" placeholder="fruit_kiwi" required><small>латиница, навсегда</small></label><label>Фракция<select name="faction" required><?php foreach($factions as $fk=>$f): ?><option value="<?= e($fk) ?>" <?= $factionFilter===$fk?'selected':'' ?>><?= e($f['icon'].' '.$f['name']) ?></option><?php endforeach; ?></select></label></div>
        <div class="form-row"><label>Имя<input name="name" maxlength="60" required></label><label>Значок<input name="icon" maxlength="4" placeholder="🥝"></label></div>
        <label>Описание<input name="description" maxlength="180"></label>
        <div class="form-row"><label>Редкость<select name="rarity"><?php foreach($rarityMeta as $r=>$m): ?><option value="<?= e($r) ?>"><?= e($m['name']) ?></option><?php endforeach; ?></select></label><label>Порядок<input type="number" name="sort_order" value="0" min="0"></label></div>
        <label class="check-inline"><input type="checkbox" name="is_active" value="1" checked> Активна</label>
        <button class="btn btn-primary btn-wide">Добавить карту</button>
    </form></details>
    <?php foreach($allCards as $c): if($factionFilter!==''&&$c['faction']!==$factionFilter)continue; $cid=(int)$c['id'];$hasArt=hero_card_art_path((string)$c['code'])!==''; ?>
    <article class="panel hca-card <?= (int)$c['is_active']?'':'is-off' ?>">
        <div class="hca-preview"><?= hero_card_html($c) ?></div>
        <div class="hca-body">
            <form method="post" class="compact-form"><?= csrf_field() ?><input type="hidden" name="action" value="save_hero_card"><input type="hidden" name="card_id" value="<?= $cid ?>">
                <div class="hca-meta"><code><?= e((string)$c['code']) ?></code><span><?= e($factions[$c['faction']]['name']??$c['faction']) ?> · <?= e($c['combo_key']!==null?(string)($catalog[$c['combo_key']]['name']??$c['combo_key']):'комбинация на выбор') ?></span><span>у <?= $owners[$cid]??0 ?> игр.</span></div>
                <div class="form-row"><label>Имя<input name="name" maxlength="60" value="<?= e((string)$c['name']) ?>" required></label><label class="hca-icon">Значок<input name="icon" maxlength="4" value="<?= e((string)$c['icon']) ?>"></label></div>
                <label>Описание<input name="description" maxlength="180" value="<?= e((string)$c['description']) ?>"></label>
                <div class="form-row"><label>Редкость<select name="rarity"><?php foreach($rarityMeta as $r=>$m): ?><option value="<?= e($r) ?>" <?= $c['rarity']===$r?'selected':'' ?>><?= e($m['name']) ?></option><?php endforeach; ?></select></label><label>Порядок<input type="number" name="sort_order" min="0" value="<?= (int)$c['sort_order'] ?>"></label></div>
                <div class="hca-row"><label class="check-inline"><input type="checkbox" name="is_active" value="1" <?= (int)$c['is_active']?'checked':'' ?>> Активна</label><button class="btn btn-primary">Сохранить</button></div>
            </form>
            <form method="post" enctype="multipart/form-data" class="hca-art"><?= csrf_field() ?><input type="hidden" name="card_id" value="<?= $cid ?>">
                <input type="file" name="art" accept="image/webp,image/png,image/jpeg" aria-label="Файл арта">
                <button class="btn" name="action" value="upload_hero_art"><?= $hasArt?'Заменить арт':'Загрузить арт' ?></button>
                <?php if($hasArt): ?><button class="btn btn-danger" name="action" value="delete_hero_art" formnovalidate data-confirm="Удалить арт карты?">Удалить</button><?php endif; ?>
            </form>
        </div>
    </article>
    <?php endforeach; ?>
</div>
</section>
<?php elseif($section==='leagues'): $leagues=db()->query('SELECT * FROM league_definitions ORDER BY min_rating,sort_order,id')->fetchAll();$new=['id'=>0,'league_key'=>'','name'=>'','short_name'=>'','min_rating'=>2500,'icon'=>'★','css_class'=>'legend','reward_coins'=>50000,'reward_dice'=>200,'reward_xp'=>1500,'sort_order'=>100,'is_active'=>1]; ?>
<div class="section-head"><div><span class="eyebrow">Сезонная экономика</span><h1>Лиги и награды</h1></div></div><div class="league-admin-grid"><?php foreach(array_merge($leagues,[$new])as$l): ?><form method="post" class="panel league-admin-card"><?= csrf_field() ?><input type="hidden" name="action" value="save_league"><input type="hidden" name="league_id" value="<?= (int)$l['id'] ?>"><div class="form-row"><label>Ключ<input name="league_key" value="<?= e((string)$l['league_key']) ?>" required></label><label>CSS-класс<input name="css_class" value="<?= e((string)$l['css_class']) ?>" required></label></div><div class="form-row"><label>Название<input name="name" value="<?= e((string)$l['name']) ?>" required></label><label>Короткое<input name="short_name" value="<?= e((string)$l['short_name']) ?>" required></label></div><div class="form-row three-cols"><label>Рейтинг<input name="min_rating" type="number" min="0" value="<?= (int)$l['min_rating'] ?>"></label><label>Знак<input name="icon" value="<?= e((string)$l['icon']) ?>"></label><label>Порядок<input name="sort_order" type="number" value="<?= (int)$l['sort_order'] ?>"></label></div><div class="form-row three-cols"><label>Монеты<input name="reward_coins" type="number" min="0" value="<?= (int)$l['reward_coins'] ?>"></label><label>Кости<input name="reward_dice" type="number" min="0" value="<?= (int)$l['reward_dice'] ?>"></label><label>Опыт<input name="reward_xp" type="number" min="0" value="<?= (int)$l['reward_xp'] ?>"></label></div><label class="check-inline"><input type="checkbox" name="is_active" <?= (int)$l['is_active']?'checked':'' ?>> активна</label><button class="btn btn-primary btn-wide">Сохранить</button></form><?php endforeach; ?></div>
<?php elseif($section==='tournaments'): $tournaments=db()->query("SELECT t.*,(SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id=t.id) joined FROM tournaments t ORDER BY t.starts_at DESC,t.id DESC LIMIT 100")->fetchAll(); $blankTournament=['id'=>0,'title'=>'','description'=>'','registration_opens_at'=>'','starts_at'=>date('Y-m-d\\TH:i',time()+86400),'ends_at'=>date('Y-m-d\\TH:i',time()+93600),'notify_before_minutes'=>setting_int('tournament_default_notify_minutes',60,5,10080),'max_players'=>32,'entry_fee'=>250,'prize_coins'=>15000,'reward_dice'=>0,'accent_color'=>'#DDBA68','is_featured'=>1,'min_rating'=>0,'status'=>'registration','joined'=>0]; ?>
<div class="section-head"><div><span class="eyebrow">События клуба</span><h1>Редактор турниров</h1><p>Создавайте турниры, задавайте время подсветки, взносы, призы и ограничения рейтинга.</p></div></div>
<div class="admin-tournament-grid">
<?php foreach(array_merge([$blankTournament],$tournaments) as $index=>$t): $isNew=(int)$t['id']===0; ?>
<form method="post" class="panel admin-tournament-card" style="--tournament-accent:<?= e((string)$t['accent_color']) ?>">
<?= csrf_field() ?><input type="hidden" name="action" value="save_tournament"><input type="hidden" name="tournament_id" value="<?= (int)$t['id'] ?>">
<div class="admin-card-title"><span><?= game_icon('trophy') ?></span><div><small><?= $isNew?'НОВОЕ СОБЫТИЕ':'TOURNAMENT #'.(int)$t['id'] ?></small><h2><?= $isNew?'Создать турнир':e((string)$t['title']) ?></h2></div><?php if(!$isNew): ?><i><?= (int)$t['joined'] ?> участников</i><?php endif; ?></div>
<label>Название<input name="title" maxlength="100" value="<?= e((string)$t['title']) ?>" required></label><label>Описание<textarea name="description" rows="2" maxlength="255"><?= e((string)$t['description']) ?></textarea></label>
<div class="form-row three-cols"><label>Регистрация с<input type="datetime-local" name="registration_opens_at" value="<?= $t['registration_opens_at']?e(date('Y-m-d\\TH:i',strtotime((string)$t['registration_opens_at']))):'' ?>"></label><label>Старт<input type="datetime-local" name="starts_at" value="<?= e(date('Y-m-d\\TH:i',strtotime((string)$t['starts_at']))) ?>" required></label><label>Завершение<input type="datetime-local" name="ends_at" value="<?= $t['ends_at']?e(date('Y-m-d\\TH:i',strtotime((string)$t['ends_at']))):'' ?>"></label></div>
<div class="form-row three-cols"><label>Макс. игроков<input type="number" min="2" max="10000" name="max_players" value="<?= (int)$t['max_players'] ?>"></label><label>Взнос, монеты<input type="number" min="0" name="entry_fee" value="<?= (int)$t['entry_fee'] ?>"></label><label>Мин. рейтинг<input type="number" min="0" name="min_rating" value="<?= (int)$t['min_rating'] ?>"></label></div>
<div class="form-row three-cols"><label>Приз, монеты<input type="number" min="0" name="prize_coins" value="<?= (int)$t['prize_coins'] ?>"></label><label>Приз, кости<input type="number" min="0" name="reward_dice" value="<?= (int)$t['reward_dice'] ?>"></label><label>Уведомлять за, мин.<input type="number" min="5" max="10080" name="notify_before_minutes" value="<?= (int)$t['notify_before_minutes'] ?>"></label></div>
<div class="form-row three-cols"><label>Статус<select name="status"><?php foreach(['scheduled'=>'Запланирован','registration'=>'Регистрация','running'=>'Идёт','finished'=>'Завершён','cancelled'=>'Отменён'] as$value=>$label): ?><option value="<?= e($value) ?>" <?= (string)$t['status']===$value?'selected':'' ?>><?= e($label) ?></option><?php endforeach; ?></select></label><label>Акцент<input name="accent_color" value="<?= e((string)$t['accent_color']) ?>" pattern="#[0-9A-Fa-f]{6}"></label><label class="check-card compact-check"><input type="checkbox" name="is_featured" <?= (int)$t['is_featured']?'checked':'' ?>><span><b>Подсвечивать</b><small>Показывать в лобби</small></span></label></div>
<div class="admin-form-actions"><button class="btn btn-primary"><?= $isNew?'Создать турнир':'Сохранить' ?></button><?php if(!$isNew&&(string)$t['status']!=='cancelled'): ?><button class="btn btn-danger" name="action" value="cancel_tournament" formnovalidate>Отменить</button><?php endif; ?></div>
</form><?php endforeach; ?>
</div>
<?php elseif($section==='seasons'): process_season_rollover(); $season=current_season(db(),true); $seasonHistory=db()->query("SELECT s.*,(SELECT username FROM season_results sr JOIN users u ON u.id=sr.user_id WHERE sr.season_id=s.id ORDER BY sr.final_rank LIMIT 1) champion FROM seasons s ORDER BY s.id DESC LIMIT 12")->fetchAll(); ?>
<div class="section-head"><div><span class="eyebrow">Рейтинговые циклы</span><h1>Сезоны</h1><p>Автоматический сброс рейтинга по окончании периода с сохранением итоговой таблицы.</p></div></div>
<div class="season-admin-layout"><form method="post" class="panel season-settings-card"><?= csrf_field() ?><input type="hidden" name="action" value="save_season_settings"><div class="admin-card-title"><span><?= game_icon('rating') ?></span><div><small>SEASON ENGINE</small><h2>Автоматический сезон</h2></div></div><label class="check-card"><input type="checkbox" name="season_enabled" <?= setting('season_enabled','0')==='1'?'checked':'' ?>><span><b>Сезоны включены</b><small>Рейтинг сбрасывается автоматически</small></span></label><div class="form-row"><label>Длительность, месяцев<input type="number" min="1" max="12" name="season_duration_months" value="<?= setting_int('season_duration_months',3,1,12) ?>"></label><label>Рейтинг после сброса<input type="number" min="0" name="season_reset_rating" value="<?= setting_int('season_reset_rating',0,0,1000000) ?>"></label></div><label>Шаблон названия<input name="season_name_pattern" value="<?= e((string)setting('season_name_pattern','Сезон {n}')) ?>"><small>Используйте {n} для номера сезона.</small></label><label>Следующий сброс<input type="datetime-local" name="season_next_reset_at" value="<?= setting('season_next_reset_at','')?e(date('Y-m-d\\TH:i',strtotime((string)setting('season_next_reset_at')))):'' ?>"></label><button class="btn btn-primary btn-wide">Сохранить сезоны</button></form>
<section class="panel current-season-admin"><span class="eyebrow">Текущий цикл</span><h2><?= $season?e((string)$season['name']):'Сезон ещё не запущен' ?></h2><?php if($season): ?><div class="season-admin-countdown" data-countdown="<?= e((string)$season['ends_at']) ?>"><b><?= e(date('d.m.Y H:i',strtotime((string)$season['ends_at']))) ?></b><small>до автоматического сброса</small></div><div class="season-admin-stats"><span><small>Старт</small><b><?= e(date('d.m.Y',strtotime((string)$season['starts_at']))) ?></b></span><span><small>Сброс до</small><b><?= (int)$season['reset_rating'] ?></b></span></div><form method="post" onsubmit="return confirm('Завершить текущий сезон и сбросить рейтинг прямо сейчас?')"><?= csrf_field() ?><input type="hidden" name="action" value="force_season_reset"><button class="btn btn-danger btn-wide">Завершить сезон сейчас</button></form><?php else: ?><p>Включите сезоны и сохраните настройки. Новый сезон создастся автоматически.</p><?php endif; ?></section></div>
<div class="panel season-history-admin"><div class="section-head compact"><div><span class="eyebrow">Архив</span><h2>История сезонов</h2></div></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Сезон</th><th>Период</th><th>Статус</th><th>Чемпион</th><th>Сброс</th></tr></thead><tbody><?php foreach($seasonHistory as$row): ?><tr><td><b><?= e((string)$row['name']) ?></b></td><td><?= e(date('d.m.Y',strtotime((string)$row['starts_at']))) ?> — <?= e(date('d.m.Y',strtotime((string)$row['ends_at']))) ?></td><td><span class="status-pill status-<?= e((string)$row['status']) ?>"><?= e((string)$row['status']) ?></span></td><td><?= e((string)($row['champion']?:'—')) ?></td><td><?= (int)$row['reset_rating'] ?></td></tr><?php endforeach; ?><?php if(!$seasonHistory): ?><tr><td colspan="5">История появится после запуска сезона.</td></tr><?php endif; ?></tbody></table></div></div>
<?php elseif(in_array($section,['modules','plugins'],true)): $extensionType=$section==='plugins'?'plugin':'module';$extensionList=installed_extensions($extensionType);$manifestFile=extension_manifest_name($extensionType); ?>
<div class="section-head extension-section-head"><div><span class="eyebrow">EXTENSION VAULT</span><h1><?= $extensionType==='plugin'?'Плагины':'Модули' ?></h1><p><?= $extensionType==='plugin'?'Подключайте игровые интеграции, обработчики и дополнительные механики.':'Добавляйте новые разделы, события, магазины и игровые системы.' ?></p></div><span class="extension-count-badge"><?= count($extensionList) ?> установлено</span></div>
<div class="extension-admin-grid">
<section class="panel extension-upload-card">
    <div class="extension-upload-icon"><?= game_icon($extensionType==='plugin'?'plugins':'modules') ?><i><?= game_icon('sparkles') ?></i></div>
    <div><small>SECURE ZIP INSTALLER</small><h2>Загрузить <?= $extensionType==='plugin'?'плагин':'модуль' ?></h2><p>Архив проверяется на обход путей, символические ссылки, опасные файлы и превышение лимитов.</p></div>
    <form method="post" enctype="multipart/form-data" class="extension-upload-form">
        <?= csrf_field() ?><input type="hidden" name="action" value="upload_extension"><input type="hidden" name="extension_type" value="<?= e($extensionType) ?>">
        <label class="extension-dropzone"><input type="file" name="extension_zip" accept=".zip,application/zip" required><span><?= game_icon('upload') ?></span><b>Выберите ZIP-архив</b><small>До <?= setting_int('extension_upload_max_mb',20,1,100) ?> МБ · <?= e($manifestFile) ?> обязателен</small></label>
        <button class="btn btn-primary btn-wide">Проверить и установить</button>
    </form>
    <details class="manifest-help"><summary>Формат <?= e($manifestFile) ?></summary><pre>{
  "name": "Название расширения",
  "slug": "unique-extension",
  "type": "<?= e($extensionType) ?>",
  "version": "1.0.0",
  "author": "Developer",
  "description": "Описание",
  "entry": "bootstrap.php",
  "min_php": "7.4.0",
  "min_game_version": "0.9.0"
}</pre></details>
</section>
<section class="extension-list-area">
<?php if(!$extensionList): ?>
    <div class="panel extension-empty-state"><?= game_icon($extensionType==='plugin'?'plugins':'modules') ?><h2>Пока ничего не установлено</h2><p>Загрузите первый ZIP-архив. Новое расширение устанавливается выключенным, чтобы вы могли проверить его перед запуском.</p></div>
<?php else: ?>
    <div class="extension-card-grid">
    <?php foreach($extensionList as$ext): $enabled=(int)$ext['is_enabled']===1; ?>
        <article class="panel extension-card <?= $enabled?'is-enabled':'is-disabled' ?> <?= $ext['last_error']?'has-error':'' ?>">
            <div class="extension-card-glow"></div>
            <header><span class="extension-emblem"><?= game_icon($extensionType==='plugin'?'plugins':'modules') ?></span><div><small><?= e(strtoupper($extensionType)) ?> · v<?= e((string)$ext['version']) ?></small><h2><?= e((string)$ext['name']) ?></h2></div><i><?= $enabled?'ВКЛЮЧЕН':'ВЫКЛЮЧЕН' ?></i></header>
            <p><?= e((string)($ext['description']?:'Описание расширения не указано.')) ?></p>
            <div class="extension-meta"><span><small>Slug</small><b><?= e((string)$ext['slug']) ?></b></span><span><small>Автор</small><b><?= e((string)($ext['author']?:'Не указан')) ?></b></span><span><small>Запуск</small><b><?= e((string)$ext['entry_file']) ?></b></span></div>
            <?php if($ext['last_error']): ?><div class="extension-error"><?= game_icon('warning') ?><span><b>Ошибка загрузки</b><small><?= e((string)$ext['last_error']) ?></small></span></div><?php endif; ?>
            <div class="extension-actions">
                <form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="toggle_extension"><input type="hidden" name="extension_id" value="<?= (int)$ext['id'] ?>"><input type="hidden" name="extension_type" value="<?= e($extensionType) ?>"><?php if(!$enabled): ?><input type="hidden" name="enable_extension" value="1"><?php endif; ?><button class="btn <?= $enabled?'btn-secondary':'btn-primary' ?> btn-wide"><?= $enabled?'Выключить':'Включить' ?></button></form>
                <form method="post" onsubmit="return confirm('Удалить расширение и все его файлы?')"><?= csrf_field() ?><input type="hidden" name="action" value="delete_extension"><input type="hidden" name="extension_id" value="<?= (int)$ext['id'] ?>"><button class="btn btn-danger" title="Удалить"><?= game_icon('trash') ?></button></form>
            </div>
            <footer><span>Установлено <?= e(date('d.m.Y H:i',strtotime((string)$ext['installed_at']))) ?></span><span><?= $enabled?'Загружается вместе с игрой':'Не влияет на игру' ?></span></footer>
        </article>
    <?php endforeach; ?>
    </div>
<?php endif; ?>
</section>
</div>
<?php elseif($section==='system'): $health=system_health_report();$audits=db()->query("SELECT aal.*,u.username FROM admin_audit_logs aal JOIN users u ON u.id=aal.admin_id ORDER BY aal.id DESC LIMIT 80")->fetchAll();$cronRun=db()->query("SELECT * FROM cron_runs WHERE job_key='maintenance' LIMIT 1")->fetch(); ?>
<div class="section-head"><div><span class="eyebrow">SOVEREIGN OPERATIONS</span><h1>Система и защита</h1><p>Диагностика сервера, безопасность входа, обслуживание и резервные копии.</p></div><span class="system-security-score"><?= count(array_filter($health,static fn($c)=>$c['ok'])) ?>/<?= count($health) ?></span></div>
<div class="admin-system-grid">
<section class="panel system-health-card"><div class="admin-card-title"><span><?= game_icon('shield') ?></span><div><small>SERVER HEALTH</small><h2>Состояние сервера</h2></div></div><div class="system-health-list"><?php foreach($health as$check): ?><div class="<?= $check['ok']?'is-ok':'is-bad' ?>"><i><?= $check['ok']?'✓':'!' ?></i><span><b><?= e((string)$check['name']) ?></b><small><?= e((string)$check['value']) ?></small></span></div><?php endforeach; ?></div></section>
<form method="post" class="panel system-settings-card"><?= csrf_field() ?><input type="hidden" name="action" value="save_system_settings"><div class="admin-card-title"><span><?= game_icon('lock') ?></span><div><small>RUNTIME SECURITY</small><h2>Безопасность</h2></div></div><div class="form-row"><label class="check-card"><input type="checkbox" name="force_https" <?= setting('force_https','0')==='1'?'checked':'' ?>><span><b>Только HTTPS</b><small>Перенаправлять HTTP на HTTPS</small></span></label><label class="check-card"><input type="checkbox" name="maintenance_mode" <?= setting('maintenance_mode','0')==='1'?'checked':'' ?>><span><b>Технические работы</b><small>Администраторы сохраняют доступ</small></span></label></div><label>Сообщение технических работ<textarea name="maintenance_message" rows="2"><?= e((string)setting('maintenance_message','Poker Wars временно закрыта на техническое обслуживание.')) ?></textarea></label><label>IP-адреса с доступом к админке<textarea name="admin_ip_allowlist" rows="2" placeholder="Оставьте пустым, чтобы разрешить все IP"><?= e((string)setting('admin_ip_allowlist','')) ?></textarea><small>Точные IPv4/IPv6 через запятую или с новой строки. Не включайте без статического IP.</small></label><div class="form-row four-cols"><label>Сессия, мин<input type="number" name="session_idle_minutes" min="15" max="1440" value="<?= setting_int('session_idle_minutes',180,15,1440) ?>"></label><label>Смена ID, мин<input type="number" name="session_rotate_minutes" min="5" max="240" value="<?= setting_int('session_rotate_minutes',30,5,240) ?>"></label><label>Попыток входа<input type="number" name="login_max_attempts" min="3" max="20" value="<?= setting_int('login_max_attempts',5,3,20) ?>"></label><label>Блокировка, мин<input type="number" name="login_lock_minutes" min="5" max="1440" value="<?= setting_int('login_lock_minutes',30,5,1440) ?>"></label></div><button class="btn btn-primary btn-wide">Сохранить защиту</button></form>
<section class="panel system-tools-card"><div class="admin-card-title"><span><?= game_icon('settings') ?></span><div><small>MAINTENANCE</small><h2>Обслуживание</h2></div></div><div class="system-tool-actions"><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="run_maintenance"><button class="btn btn-primary btn-wide">Запустить обслуживание</button></form><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="clear_runtime_cache"><button class="btn btn-secondary btn-wide">Очистить кэш</button></form><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="download_backup"><button class="btn btn-secondary btn-wide">Скачать резервную копию SQL</button></form></div><div class="cron-control"><small>Последний Cron</small><b><?= $cronRun&&$cronRun['last_run_at']?e(date('d.m.Y H:i',strtotime((string)$cronRun['last_run_at']))):'ещё не запускался' ?></b><code><?= e(absolute_app_url('/cron.php?token='.(string)setting('cron_token',''))) ?></code><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="rotate_cron_token"><button class="btn btn-ghost btn-small">Сменить токен</button></form></div></section>
<section class="panel audit-log-card"><div class="admin-card-title"><span><?= game_icon('history') ?></span><div><small>ADMIN AUDIT</small><h2>Журнал действий</h2></div></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Время</th><th>Администратор</th><th>Действие</th><th>Статус</th><th>IP</th></tr></thead><tbody><?php foreach($audits as$a): ?><tr><td><?= e(date('d.m H:i',strtotime((string)$a['created_at']))) ?></td><td><?= e((string)$a['username']) ?></td><td><code><?= e((string)$a['action_key']) ?></code></td><td><span class="audit-status status-<?= e((string)$a['status']) ?>"><?= e((string)$a['status']) ?></span></td><td><?= e((string)$a['request_ip']) ?></td></tr><?php endforeach; ?><?php if(!$audits): ?><tr><td colspan="5">Действия ещё не зарегистрированы.</td></tr><?php endif; ?></tbody></table></div></section>
</div>
<?php elseif($section==='settings'): ?>
<div class="section-head"><div><span class="eyebrow">Конфигурация</span><h1>Настройки и платежи</h1></div></div><form method="post" class="panel settings-form"><?= csrf_field() ?><input type="hidden" name="action" value="save_settings"><label>Название сайта<input name="site_name" value="<?= e((string)setting('site_name','Poker Wars')) ?>"></label><div class="secure-admin-setting"><div><?= game_icon('lock') ?><span><b>Закрытый путь админки</b><small>Прямой /admin/ недоступен.</small></span></div><label>Секретный маршрут<input name="admin_route_slug" minlength="12" maxlength="64" value="<?= e(admin_route_slug()) ?>"></label><code><?= e(admin_url()) ?></code></div><div class="form-row"><label class="check-card"><input type="checkbox" name="registration_enabled" <?= setting('registration_enabled','1')==='1'?'checked':'' ?>><span><b>Регистрация</b><small>Новые аккаунты</small></span></label><label class="check-card"><input type="checkbox" name="lobby_chat_enabled" <?= setting('lobby_chat_enabled','1')==='1'?'checked':'' ?>><span><b>Чат лобби</b><small>Общий канал</small></span></label></div><h2>Игровой стол</h2><div class="form-row three-cols"><label>Время хода, секунд<input name="game_turn_seconds" type="number" min="15" max="120" value="<?= setting_int('game_turn_seconds',60,15,120) ?>"></label><label>Громкость музыки, %<input name="table_music_volume" type="number" min="0" max="100" value="<?= setting_int('table_music_volume',22,0,100) ?>"></label><label>Приглашение действует, минут<input name="room_invite_expire_minutes" type="number" min="5" max="180" value="<?= setting_int('room_invite_expire_minutes',30,5,180) ?>"></label></div><div class="form-row"><label class="check-card"><input type="checkbox" name="table_music_enabled" <?= setting('table_music_enabled','1')==='1'?'checked':'' ?>><span><b>Классический покер-джаз</b><small>Фортепиано, контрабас и щётки; запускается после первого действия игрока</small></span></label><div class="check-card static-check"><span><?= game_icon('timer') ?></span><span><b>Серверный таймер</b><small>После истечения времени ход завершается автоматически.</small></span></div></div><h2>Компьютерные соперники</h2><div class="form-row three-cols"><label class="check-card"><input type="checkbox" name="bot_tables_enabled" <?= setting('bot_tables_enabled','1')==='1'?'checked':'' ?>><span><b>Столы ботов</b><small>Компьютерные игроки создают открытые столы в лобби</small></span></label><label>Открытых столов<input name="bot_tables_target" type="number" min="1" max="20" value="<?= setting_int('bot_tables_target',5,1,20) ?>"></label><label>Пауза между действиями, сек.<input name="bot_think_seconds" type="number" min="1" max="12" value="<?= setting_int('bot_think_seconds',3,1,12) ?>"></label></div><h2>Экономика выхода и подарков</h2><div class="form-row three-cols"><label>Штраф %<input name="leave_penalty_percent" type="number" value="<?= setting_int('leave_penalty_percent',50,0,500) ?>"></label><label>Наград за выход/сутки<input name="abandon_reward_daily_limit" type="number" value="<?= setting_int('abandon_reward_daily_limit',3,0,3) ?>"></label><label>Подарков/сутки<input name="friend_gift_daily_limit" type="number" value="<?= setting_int('friend_gift_daily_limit',10,1,100) ?>"></label></div><div class="form-row three-cols"><label>Первая %<input name="abandon_reward_first" type="number" value="<?= setting_int('abandon_reward_first',50,0,100) ?>"></label><label>Вторая %<input name="abandon_reward_second" type="number" value="<?= setting_int('abandon_reward_second',30,0,100) ?>"></label><label>Третья %<input name="abandon_reward_third" type="number" value="<?= setting_int('abandon_reward_third',10,0,100) ?>"></label></div><h2>Модули и плагины</h2><div class="form-row"><label>Максимальный размер ZIP, МБ<input name="extension_upload_max_mb" type="number" min="1" max="100" value="<?= setting_int('extension_upload_max_mb',20,1,100) ?>"></label><div class="check-card static-check"><span><?= game_icon('lock') ?></span><span><b>Защищённая установка</b><small>Проверка путей, типов файлов и размеров включена всегда.</small></span></div></div><h2>Платёжные системы</h2><div class="payment-settings-grid payment-settings-grid-v7">
<section class="payment-settings-card provider-yoomoney"><div class="payment-settings-title"><span>ЮM</span><div><b>ЮMoney</b><small>Отдельный кошелёк и HTTP-уведомления</small></div></div><label class="check-inline"><input type="checkbox" name="payment_yoomoney_enabled" <?= setting('payment_yoomoney_enabled','0')==='1'?'checked':'' ?>> включить</label><label>Номер кошелька<input name="payment_yoomoney_wallet" value="<?= e((string)setting('payment_yoomoney_wallet','')) ?>"></label><label>Секрет уведомлений<input type="password" name="payment_yoomoney_secret" placeholder="Оставьте пустым, чтобы не менять"></label><small class="callback-note">Callback: <?= e(absolute_app_url('/payment/yoomoney_notify.php')) ?></small></section>
<section class="payment-settings-card provider-yookassa"><div class="payment-settings-title"><span>ЮK</span><div><b>ЮKassa</b><small>API и webhook</small></div></div><label class="check-inline"><input type="checkbox" name="payment_yookassa_enabled" <?= setting('payment_yookassa_enabled','0')==='1'?'checked':'' ?>> включить ЮKassa</label><label class="check-inline"><input type="checkbox" name="payment_cards_enabled" <?= setting('payment_cards_enabled','0')==='1'?'checked':'' ?>> отдельная кнопка карт</label><label class="check-inline"><input type="checkbox" name="payment_sbp_enabled" <?= setting('payment_sbp_enabled','0')==='1'?'checked':'' ?>> QR-код СБП</label><label>Shop ID<input name="payment_yookassa_shop_id" value="<?= e((string)setting('payment_yookassa_shop_id','')) ?>"></label><label>Secret Key<input type="password" name="payment_yookassa_secret_key" placeholder="Оставьте пустым, чтобы не менять"></label><div class="form-row"><label class="check-inline"><input type="checkbox" name="payment_yookassa_receipt_enabled" <?= setting('payment_yookassa_receipt_enabled','0')==='1'?'checked':'' ?>> чек</label><label>НДС<input name="payment_yookassa_vat_code" type="number" min="1" max="6" value="<?= setting_int('payment_yookassa_vat_code',1,1,6) ?>"></label></div><label class="check-inline"><input type="checkbox" name="payment_yookassa_accept_test" <?= setting('payment_yookassa_accept_test','0')==='1'?'checked':'' ?>> тестовые платежи</label><small class="callback-note">Webhook: <?= e(absolute_app_url('/payment/yookassa_webhook.php')) ?></small></section>
<section class="payment-settings-card provider-lava"><div class="payment-settings-title"><span>L</span><div><b>Lava</b><small>Business invoice API</small></div></div><label class="check-inline"><input type="checkbox" name="payment_lava_enabled" <?= setting('payment_lava_enabled','0')==='1'?'checked':'' ?>> включить</label><label>Shop ID<input name="payment_lava_shop_id" value="<?= e((string)setting('payment_lava_shop_id','')) ?>"></label><label>Secret Key<input type="password" name="payment_lava_secret_key" placeholder="Оставьте пустым, чтобы не менять"></label><label>Webhook Key<input type="password" name="payment_lava_webhook_key" placeholder="Дополнительный ключ хуков"></label><small class="callback-note">Webhook: <?= e(absolute_app_url('/payment/lava_webhook.php')) ?></small></section>
<section class="payment-settings-card provider-robokassa"><div class="payment-settings-title"><span>R</span><div><b>Robokassa</b><small>Платёжная форма и ResultURL</small></div></div><label class="check-inline"><input type="checkbox" name="payment_robokassa_enabled" <?= setting('payment_robokassa_enabled','0')==='1'?'checked':'' ?>> включить</label><label>MerchantLogin<input name="payment_robokassa_login" value="<?= e((string)setting('payment_robokassa_login','')) ?>"></label><label>Пароль #1<input type="password" name="payment_robokassa_password1" placeholder="Оставьте пустым, чтобы не менять"></label><label>Пароль #2<input type="password" name="payment_robokassa_password2" placeholder="Оставьте пустым, чтобы не менять"></label><div class="form-row"><label>Хэш<select name="payment_robokassa_hash"><?php foreach(['MD5','SHA256','SHA512']as$h): ?><option <?= setting('payment_robokassa_hash','MD5')===$h?'selected':'' ?>><?= $h ?></option><?php endforeach; ?></select></label><label class="check-inline"><input type="checkbox" name="payment_robokassa_test" <?= setting('payment_robokassa_test','1')==='1'?'checked':'' ?>> тестовый режим</label></div><small class="callback-note">ResultURL: <?= e(absolute_app_url('/payment/robokassa_result.php')) ?></small></section>
<section class="payment-settings-card provider-webmoney"><div class="payment-settings-title"><span>WM</span><div><b>WebMoney</b><small>Merchant Interface</small></div></div><label class="check-inline"><input type="checkbox" name="payment_webmoney_enabled" <?= setting('payment_webmoney_enabled','0')==='1'?'checked':'' ?>> включить</label><label>Кошелёк<input name="payment_webmoney_purse" value="<?= e((string)setting('payment_webmoney_purse','')) ?>"></label><label>Secret Key<input type="password" name="payment_webmoney_secret_key" placeholder="Оставьте пустым, чтобы не менять"></label><label>Подпись<select name="payment_webmoney_signature_method"><option <?= setting('payment_webmoney_signature_method','SHA256')==='SHA256'?'selected':'' ?>>SHA256</option><option <?= setting('payment_webmoney_signature_method')==='MD5'?'selected':'' ?>>MD5</option></select></label><label class="check-inline"><input type="checkbox" name="payment_webmoney_accept_test" <?= setting('payment_webmoney_accept_test','0')==='1'?'checked':'' ?>> тестовые платежи</label><small class="callback-note">ResultURL: <?= e(absolute_app_url('/payment/webmoney_result.php')) ?></small></section>
</div><label class="check-card"><input type="checkbox" name="payment_manual_enabled" <?= setting('payment_provider','disabled')==='manual'?'checked':'' ?>><span><b>Ручные заявки</b><small>Резервный способ</small></span></label><label>Сообщение при отключённых платежах<textarea name="payment_shop_text" rows="2"><?= e((string)setting('payment_shop_text','')) ?></textarea></label><button class="btn btn-primary">Сохранить настройки</button></form>
<?php endif; ?></section></div><?php render_legacy_footer(); ?>
