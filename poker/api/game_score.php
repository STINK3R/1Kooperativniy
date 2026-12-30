<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$roomId = (int)($data['room_id'] ?? 0);
$categoryKey = preg_replace('/[^a-z0-9_]/','',(string)($data['category_key'] ?? ''));
$resultMode = (($data['result_mode'] ?? 'positive') === 'negative') ? 'negative' : 'positive';
$pdo = db();
try { process_expired_game_turn($pdo,$roomId); } catch (Throwable $ignored) {}
try {
    $pdo->beginTransaction();
    $stmt=$pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');$stmt->execute([$roomId]);$room=$stmt->fetch();
    if(!$room||$room['status']!=='playing') throw new RuntimeException('Партия сейчас не идёт.');
    // Экран в это время и сам держит кнопку в ожидании; сюда попадёт только запоздавшее нажатие
    if ($hold = turn_hold_state($room)) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Соперник ещё смотрит результат прошлого хода.', 'hold' => $hold], 409);
    }
    if((int)$room['current_player_id']!==(int)$user['id']) throw new RuntimeException('Сейчас ход другого игрока.');
    $stmt=$pdo->prepare('SELECT * FROM game_turns WHERE room_id=? AND round_no=? AND user_id=? FOR UPDATE');
    $stmt->execute([$roomId,(int)$room['current_round'],(int)$user['id']]);$turn=$stmt->fetch();
    if(!$turn||(int)$turn['rolls_used']<1) throw new RuntimeException('Сначала бросьте кости.');
    if($turn['status']!=='active') throw new RuntimeException('Очки уже записаны.');
    if(game_turn_is_expired($turn)) throw new RuntimeException('Время хода истекло.');
    $dice=json_decode($turn['dice_json'],true)?:[];
    if(room_uses_classic_rules($room)) {
        $available=classic_available_categories($pdo,$room,(int)$user['id']);
        if($categoryKey===''||!isset($available[$categoryKey])) throw new RuntimeException('Выберите свободную категорию таблицы.');
        $combo=score_classic_category($dice,$categoryKey,(int)$turn['rolls_used']);
        if($resultMode==='positive' && (string)$combo['stage']==='poker' && !(bool)$combo['valid'] && (int)$turn['rolls_used']<3) throw new RuntimeException('Эта комбинация ещё не собрана. Используйте оставшиеся броски или выберите другую категорию.');
        if($resultMode==='negative' && (string)$combo['stage']==='school' && (int)$combo['points']>=0) throw new RuntimeException('Для отрицательного исхода школа должна уйти в минус.');
        if($resultMode==='negative' && (string)$combo['stage']==='poker') { $combo['points']=0; $combo['valid']=false; }
        $stage=(string)$combo['stage'];
    } else {
        $combo=score_dice($dice);$categoryKey=(string)$combo['key'];$stage='legacy';
    }
    $stmt=$pdo->prepare('INSERT INTO game_round_scores (room_id,round_no,user_id,combination_key,combination_name,points,dice_json,rolls_used,stage_key,result_mode) VALUES (?,?,?,?,?,?,?,?,?,?)');
    $stmt->execute([$roomId,(int)$room['current_round'],(int)$user['id'],$categoryKey,(string)$combo['name'],(int)$combo['points'],json_encode($dice),(int)$turn['rolls_used'],$stage,$resultMode]);
    $pdo->prepare("UPDATE game_turns SET status='scored',combination_key=?,combination_name=?,points=? WHERE id=?")->execute([$categoryKey,(string)$combo['name'],(int)$combo['points'],(int)$turn['id']]);
    if(score_counts_to_total($stage)) $pdo->prepare('UPDATE game_players SET total_score=total_score+? WHERE room_id=? AND user_id=?')->execute([(int)$combo['points'],$roomId,(int)$user['id']]);
    advance_game($pdo,$room);
    $pdo->commit();
    live_publish($roomId);
    json_response(['ok'=>true,'combination'=>$combo,'result_mode'=>$resultMode]);
} catch(Throwable $e) { if($pdo->inTransaction())$pdo->rollBack(); json_response(['ok'=>false,'error'=>public_error_message($e)],422); }
