<?php
declare(strict_types=1);

/** Lightweight automatic database upgrades for installed copies. */
function database_column_exists(PDO $pdo, string $table, string $column): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
    );
    $stmt->execute([$table, $column]);
    return (int)$stmt->fetchColumn() > 0;
}

function database_index_exists(PDO $pdo, string $table, string $index): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?'
    );
    $stmt->execute([$table, $index]);
    return (int)$stmt->fetchColumn() > 0;
}


function apply_stage3_migration(PDO $pdo): void
{
    if (!database_column_exists($pdo, 'users', 'active_dice_skin_id')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN active_dice_skin_id INT UNSIGNED NULL AFTER nickname_style_id");
    }

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS dice_skins (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            slug VARCHAR(64) NOT NULL,
            name VARCHAR(80) NOT NULL,
            description VARCHAR(180) NOT NULL DEFAULT '',
            badge VARCHAR(40) NOT NULL DEFAULT '',
            face_color CHAR(7) NOT NULL DEFAULT '#F3E9D4',
            pip_color CHAR(7) NOT NULL DEFAULT '#17130E',
            edge_color CHAR(7) NOT NULL DEFAULT '#C8A566',
            glow_color CHAR(7) NOT NULL DEFAULT '#DDBA68',
            material VARCHAR(24) NOT NULL DEFAULT 'classic',
            price_dice INT UNSIGNED NOT NULL DEFAULT 0,
            rarity ENUM('common','rare','epic','legendary','mythic') NOT NULL DEFAULT 'common',
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            sort_order INT NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_dice_skin_slug (slug),
            KEY idx_dice_skins_catalog (is_active,sort_order,id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS user_dice_skins (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            skin_id INT UNSIGNED NOT NULL,
            purchased_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_user_dice_skin (user_id,skin_id),
            KEY idx_user_dice_skin_skin (skin_id),
            CONSTRAINT fk_user_dice_skin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_user_dice_skin_catalog FOREIGN KEY (skin_id) REFERENCES dice_skins(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $skins = [
        ['classic-ivory','Классическая слоновая кость','Сдержанный клубный набор с тёплой фактурой.','БАЗОВЫЙ','#F3E9D4','#17130E','#C8A566','#DDBA68','classic',0,'common',10],
        ['emerald-club','Изумрудный клуб','Глубокий зелёный камень с золотыми точками.','RARE','#0E4A38','#F8D98A','#C59A45','#39E2A5','emerald',280,'rare',20],
        ['imperial-gold','Имперское золото','Тяжёлые золотые кости для игроков высшей лиги.','PREMIUM','#D7A33E','#2B1805','#FFE39A','#F7C657','gold',520,'epic',30],
        ['black-obsidian','Чёрный обсидиан','Чёрный камень с холодным серебряным блеском.','EPIC','#101216','#E9EDF5','#5D6573','#A7B9D8','obsidian',690,'epic',40],
        ['royal-ruby','Королевский рубин','Рубиновая огранка и живой красный отблеск.','ROYAL','#7E1128','#FFF0CF','#D55A6C','#FF4B6E','ruby',880,'epic',50],
        ['amethyst-night','Аметистовая ночь','Фиолетовый кристалл с мягким мистическим свечением.','LIMITED','#401B63','#F7E6FF','#A970D0','#B77BFF','amethyst',1100,'legendary',60],
        ['sapphire-storm','Сапфировый шторм','Холодный синий металл и электрический контур.','VOLT','#123D72','#EEF9FF','#5FA4E8','#46C8FF','sapphire',1380,'legendary',70],
        ['frost-crown','Ледяная корона','Морозное стекло и свет северного сияния.','FROST','#DDF8FF','#16405A','#8AD7EB','#A8F5FF','frost',1650,'legendary',80],
        ['magma-core','Сердце магмы','Тёмная вулканическая поверхность с огненными жилами.','MYTHIC','#2A1510','#FFE7A3','#A33E1C','#FF6B2C','magma',2250,'mythic',90],
        ['galaxy-void','Галактическая бездна','Космический градиент и редкие звёздные вспышки.','EXCLUSIVE','#21123E','#F4EFFF','#6951A8','#B36CFF','galaxy',2900,'mythic',100],
    ];
    $skinStmt = $pdo->prepare(
        'INSERT INTO dice_skins (slug,name,description,badge,face_color,pip_color,edge_color,glow_color,material,price_dice,rarity,sort_order,is_active)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)
         ON DUPLICATE KEY UPDATE name=VALUES(name),description=VALUES(description),badge=VALUES(badge),face_color=VALUES(face_color),pip_color=VALUES(pip_color),edge_color=VALUES(edge_color),glow_color=VALUES(glow_color),material=VALUES(material),price_dice=VALUES(price_dice),rarity=VALUES(rarity),sort_order=VALUES(sort_order)'
    );
    foreach ($skins as $skin) $skinStmt->execute($skin);

    $pdo->exec("INSERT IGNORE INTO user_dice_skins (user_id,skin_id) SELECT u.id,ds.id FROM users u JOIN dice_skins ds ON ds.slug='classic-ivory'");
    $pdo->exec("UPDATE users u JOIN dice_skins ds ON ds.slug='classic-ivory' SET u.active_dice_skin_id=ds.id WHERE u.active_dice_skin_id IS NULL");
    $pdo->exec("INSERT IGNORE INTO user_nickname_colors (user_id,color_id) SELECT u.id,nc.id FROM users u JOIN (SELECT id FROM nickname_colors WHERE price_dice=0 ORDER BY sort_order,id LIMIT 1) nc");
    $pdo->exec("UPDATE users u JOIN (SELECT id,hex_color,secondary_color,tertiary_color,effect FROM nickname_colors WHERE price_dice=0 ORDER BY sort_order,id LIMIT 1) nc SET u.nickname_color=nc.hex_color,u.nickname_color_secondary=nc.secondary_color,u.nickname_color_tertiary=nc.tertiary_color,u.nickname_effect=nc.effect,u.nickname_style_id=nc.id WHERE u.nickname_style_id IS NULL");

    $settingStmt = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    foreach (['profile_show_recent_matches'=>'1','profile_show_collections'=>'1','inventory_enabled'=>'1','premium_interface_version'=>'imperial-social-2026'] as $key=>$value) {
        $settingStmt->execute([$key,$value]);
    }
}


function apply_stage4_migration(PDO $pdo): void
{
    $pdo->exec("CREATE TABLE IF NOT EXISTS login_attempts (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        login_key CHAR(64) NOT NULL,
        ip_address VARCHAR(45) NOT NULL,
        user_id BIGINT UNSIGNED NULL,
        was_successful TINYINT(1) NOT NULL DEFAULT 0,
        user_agent VARCHAR(255) NOT NULL DEFAULT '',
        attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_login_attempts_guard (login_key,ip_address,was_successful,attempted_at),
        KEY idx_login_attempts_time (attempted_at),
        CONSTRAINT fk_login_attempt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        admin_id BIGINT UNSIGNED NOT NULL,
        action_key VARCHAR(80) NOT NULL,
        status ENUM('pending','success','failed') NOT NULL DEFAULT 'pending',
        request_ip VARCHAR(45) NOT NULL,
        user_agent VARCHAR(255) NOT NULL DEFAULT '',
        payload_json TEXT NULL,
        details VARCHAR(500) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_admin_audit_created (created_at),
        KEY idx_admin_audit_admin (admin_id,created_at),
        CONSTRAINT fk_admin_audit_user FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS cron_runs (
        job_key VARCHAR(80) NOT NULL,
        last_run_at DATETIME NULL,
        last_status VARCHAR(20) NOT NULL DEFAULT 'never',
        details TEXT NULL,
        PRIMARY KEY (job_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $settings = [
        'maintenance_mode'=>'0','maintenance_message'=>'Poker Wars временно закрыта на техническое обслуживание.',
        'force_https'=>'0','admin_ip_allowlist'=>'','session_idle_minutes'=>'180','session_rotate_minutes'=>'30',
        'login_max_attempts'=>'5','login_lock_minutes'=>'30','cron_token'=>'','premium_interface_version'=>'sovereign-control-2026'
    ];
    $stmt=$pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_key=VALUES(setting_key)');
    foreach($settings as $key=>$value) $stmt->execute([$key,$value]);
    $current=(string)setting('cron_token','');
    if($current===''){
        try{$token=bin2hex(random_bytes(24));}catch(Throwable $ignored){$token=hash('sha256',uniqid('',true));}
        $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')->execute(['cron_token',$token]);
    }
    try { if (!database_index_exists($pdo,'notifications','idx_notifications_cleanup')) $pdo->exec('ALTER TABLE notifications ADD KEY idx_notifications_cleanup (is_read,created_at)'); } catch(Throwable $ignored) {}
    try { if (!database_index_exists($pdo,'payment_orders','idx_payment_orders_status_created')) $pdo->exec('ALTER TABLE payment_orders ADD KEY idx_payment_orders_status_created (status,created_at)'); } catch(Throwable $ignored) {}
    try { if (!database_index_exists($pdo,'chat_messages','idx_chat_cleanup')) $pdo->exec('ALTER TABLE chat_messages ADD KEY idx_chat_cleanup (created_at)'); } catch(Throwable $ignored) {}
}


function apply_stage153_migration(PDO $pdo): void
{
    if (!database_column_exists($pdo,'game_rooms','ruleset')) $pdo->exec("ALTER TABLE game_rooms ADD COLUMN ruleset VARCHAR(24) NOT NULL DEFAULT 'legacy' AFTER total_rounds");
    if (!database_column_exists($pdo,'game_players','school_bonus')) $pdo->exec("ALTER TABLE game_players ADD COLUMN school_bonus INT NOT NULL DEFAULT 0 AFTER total_score");
    if (!database_column_exists($pdo,'game_round_scores','rolls_used')) $pdo->exec("ALTER TABLE game_round_scores ADD COLUMN rolls_used TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER dice_json");
    if (!database_column_exists($pdo,'game_round_scores','stage_key')) $pdo->exec("ALTER TABLE game_round_scores ADD COLUMN stage_key VARCHAR(16) NOT NULL DEFAULT 'legacy' AFTER rolls_used");
    $pdo->exec("UPDATE game_rooms SET ruleset=CASE WHEN total_rounds>=17 THEN 'classic_full' WHEN total_rounds>=12 THEN 'classic_short' ELSE 'classic_school' END WHERE status='waiting' AND ruleset='legacy'");
    $stmt=$pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    $stmt->execute(['schema_version','1.5.3']);
}



function apply_stage157_migration(PDO $pdo): void
{
    if (!database_column_exists($pdo, 'game_turns', 'deadline_at')) {
        $pdo->exec("ALTER TABLE game_turns ADD COLUMN deadline_at DATETIME NULL AFTER status");
    }
    if (!database_column_exists($pdo, 'game_round_scores', 'auto_scored')) {
        $pdo->exec("ALTER TABLE game_round_scores ADD COLUMN auto_scored TINYINT(1) NOT NULL DEFAULT 0 AFTER stage_key");
    }

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS room_invitations (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            room_id BIGINT UNSIGNED NOT NULL,
            inviter_id BIGINT UNSIGNED NOT NULL,
            invitee_id BIGINT UNSIGNED NOT NULL,
            token CHAR(64) NOT NULL,
            status ENUM('pending','accepted','declined','expired') NOT NULL DEFAULT 'pending',
            expires_at DATETIME NOT NULL,
            responded_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_room_invite_target (room_id, invitee_id),
            UNIQUE KEY uq_room_invite_token (token),
            KEY idx_room_invite_user (invitee_id, status, expires_at),
            KEY idx_room_invite_room (room_id, status),
            CONSTRAINT fk_room_invite_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
            CONSTRAINT fk_room_invite_inviter FOREIGN KEY (inviter_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_room_invite_invitee FOREIGN KEY (invitee_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $stmt = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_key=VALUES(setting_key)');
    foreach ([
        'game_turn_seconds'=>'60',
        'table_music_enabled'=>'1',
        'table_music_volume'=>'22',
        'room_invite_expire_minutes'=>'30',
    ] as $key=>$value) $stmt->execute([$key,$value]);

    $seconds = setting_int('game_turn_seconds',60,10,120);
    $pdo->exec("UPDATE game_turns SET deadline_at=DATE_ADD(NOW(), INTERVAL ".(int)$seconds." SECOND) WHERE status='active' AND deadline_at IS NULL");
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')->execute(['schema_version','1.5.7']);
}

function apply_stage1513_migration(PDO $pdo): void
{
    $stmt = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    $stmt->execute(['game_turn_seconds','60']);

    // Give active turns a fresh full minute when this update is first applied.
    try {
        $pdo->exec("UPDATE game_turns SET deadline_at=DATE_ADD(NOW(), INTERVAL 60 SECOND) WHERE status='active'");
    } catch (Throwable $ignored) {}

    $stmt->execute(['schema_version','1.5.13']);
}



function apply_stage1521_migration(PDO $pdo): void
{
    // Новые столы используют только «Школу» (6) или полную таблицу из 12 строк.
    // Ожидающие старые столы на 17 раундов безопасно переводятся на 12.
    try {
        $pdo->exec("UPDATE game_rooms SET total_rounds=12,ruleset='classic_short' WHERE status IN ('waiting','playing') AND total_rounds>12");
    } catch (Throwable $ignored) {}
    try {
        $pdo->exec("UPDATE game_players gp JOIN game_rooms gr ON gr.id=gp.room_id SET gp.total_score=gp.total_score-gp.school_bonus,gp.school_bonus=0 WHERE gr.status='playing' AND gp.school_bonus<>0");
    } catch (Throwable $ignored) {}
    try {
        $pdo->exec("ALTER TABLE game_rooms MODIFY total_rounds TINYINT UNSIGNED NOT NULL DEFAULT 12");
    } catch (Throwable $ignored) {}
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version','1.5.21']);
}

function apply_stage1520_migration(PDO $pdo): void
{
    if (!database_column_exists($pdo,'users','is_bot')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN is_bot TINYINT(1) NOT NULL DEFAULT 0 AFTER active_dice_skin_id");
    }
    if (!database_column_exists($pdo,'users','tutorial_seen')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN tutorial_seen TINYINT(1) NOT NULL DEFAULT 1 AFTER is_bot");
    }
    try {
        if (!database_index_exists($pdo,'users','idx_users_bot')) {
            $pdo->exec('ALTER TABLE users ADD KEY idx_users_bot (is_bot,is_banned,id)');
        }
    } catch (Throwable $ignored) {}

    $stmt = $pdo->prepare(
        'INSERT INTO settings (setting_key,setting_value) VALUES (?,?)
         ON DUPLICATE KEY UPDATE setting_key=VALUES(setting_key)'
    );
    foreach ([
        'bot_tables_enabled'=>'1',
        'bot_tables_target'=>'5',
        'bot_think_seconds'=>'3',
    ] as $key=>$value) {
        $stmt->execute([$key,$value]);
    }

    $pdo->prepare(
        'INSERT INTO settings (setting_key,setting_value) VALUES (?,?)
         ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)'
    )->execute(['schema_version','1.5.20']);
}

function apply_stage1525_migration(PDO $pdo): void
{
    if (!database_column_exists($pdo, 'game_rooms', 'celebration_until')) {
        $pdo->exec("ALTER TABLE game_rooms ADD COLUMN celebration_until DATETIME NULL AFTER current_player_id");
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS combo_gif_sets (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        name VARCHAR(120) NOT NULL,
        description VARCHAR(500) NOT NULL DEFAULT '',
        price_dice INT NOT NULL DEFAULT 0,
        positive_self_path VARCHAR(255) NOT NULL DEFAULT '',
        positive_opponent_path VARCHAR(255) NOT NULL DEFAULT '',
        negative_self_path VARCHAR(255) NOT NULL DEFAULT '',
        negative_opponent_path VARCHAR(255) NOT NULL DEFAULT '',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        sort_order INT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_combo_gif_sets_active (is_active,sort_order,id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $pdo->exec("CREATE TABLE IF NOT EXISTS user_combo_gif_sets (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id BIGINT UNSIGNED NOT NULL,
        set_id BIGINT UNSIGNED NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_user_combo_gif_set (user_id,set_id),
        KEY idx_user_combo_gif_sets (user_id,created_at),
        CONSTRAINT fk_user_combo_gif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_user_combo_gif_set FOREIGN KEY (set_id) REFERENCES combo_gif_sets(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $check = $pdo->query("SELECT COUNT(*) FROM combo_gif_sets WHERE name='Стартовые реакции'");
    if ((int)$check->fetchColumn() === 0) {
        $stmt = $pdo->prepare("INSERT INTO combo_gif_sets (name,description,price_dice,positive_self_path,positive_opponent_path,negative_self_path,negative_opponent_path,is_active,sort_order) VALUES (?,?,?,?,?,?,?,?,?)");
        $stmt->execute([
            'Стартовые реакции',
            'Два пользовательских GIF-примера. В зависимости от исхода и того, чей ход, игра выбирает подходящий вариант.',
            0,
            '/assets/gifs/reaction_player.gif',
            '/assets/gifs/reaction_opponent.gif',
            '/assets/gifs/reaction_opponent.gif',
            '/assets/gifs/reaction_player.gif',
            1,
            1
        ]);
    }

    $stmt = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    $stmt->execute(['combo_gif_delay_seconds','3']);
    $stmt->execute(['schema_version','1.5.25']);
}


function apply_stage1526_migration(PDO $pdo): void
{
    if (!database_column_exists($pdo, 'game_round_scores', 'result_mode')) {
        $pdo->exec("ALTER TABLE game_round_scores ADD COLUMN result_mode ENUM('positive','negative') NOT NULL DEFAULT 'positive' AFTER stage_key");
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS combo_gif_items (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        set_id BIGINT UNSIGNED NOT NULL,
        slot_no TINYINT UNSIGNED NOT NULL,
        positive_self_path VARCHAR(255) NOT NULL DEFAULT '',
        positive_opponent_path VARCHAR(255) NOT NULL DEFAULT '',
        negative_self_path VARCHAR(255) NOT NULL DEFAULT '',
        negative_opponent_path VARCHAR(255) NOT NULL DEFAULT '',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        UNIQUE KEY uq_combo_gif_item_slot (set_id,slot_no),
        KEY idx_combo_gif_items_set (set_id,is_active,slot_no),
        CONSTRAINT fk_combo_gif_item_set FOREIGN KEY (set_id) REFERENCES combo_gif_sets(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $pdo->exec("CREATE TABLE IF NOT EXISTS user_combo_gif_selections (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id BIGINT UNSIGNED NOT NULL,
        item_id BIGINT UNSIGNED NOT NULL,
        outcome ENUM('positive','negative') NOT NULL,
        weight TINYINT UNSIGNED NOT NULL DEFAULT 3,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_user_combo_gif_selection (user_id,item_id,outcome),
        KEY idx_user_combo_gif_selection (user_id,outcome,weight),
        CONSTRAINT fk_user_combo_gif_selection_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_user_combo_gif_selection_item FOREIGN KEY (item_id) REFERENCES combo_gif_items(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $sets = $pdo->query("SELECT * FROM combo_gif_sets ORDER BY id")->fetchAll();
    foreach ($sets as $set) {
        $exists = $pdo->prepare('SELECT COUNT(*) FROM combo_gif_items WHERE set_id=?');
        $exists->execute([(int)$set['id']]);
        if ((int)$exists->fetchColumn() > 0) continue;
        $insert = $pdo->prepare('INSERT INTO combo_gif_items (set_id,slot_no,positive_self_path,positive_opponent_path,negative_self_path,negative_opponent_path) VALUES (?,?,?,?,?,?)');
        $paths = [
            [(string)$set['positive_self_path'],(string)$set['positive_opponent_path'],(string)$set['negative_self_path'],(string)$set['negative_opponent_path']],
            [(string)$set['positive_opponent_path'],(string)$set['positive_self_path'],(string)$set['negative_opponent_path'],(string)$set['negative_self_path']],
        ];
        foreach ($paths as $slot => $row) {
            if ($slot === 1 && trim(implode('', $row)) === '') continue;
            $insert->execute([(int)$set['id'],$slot+1,$row[0],$row[1],$row[2],$row[3]]);
        }
    }

    // Seed the requested catalog: one default pack + 20 paid packs. The two uploaded GIFs are
    // used as the initial artwork until additional pack GIF files are uploaded through the catalog.
    $default = $pdo->query("SELECT id FROM combo_gif_sets WHERE name='Классический набор. Покер' LIMIT 1")->fetchColumn();
    if (!$default) {
        $src = $pdo->query("SELECT * FROM combo_gif_sets WHERE price_dice=0 ORDER BY id LIMIT 1")->fetch();
        if ($src) {
            $pdo->prepare('UPDATE combo_gif_sets SET name=?,description=? WHERE id=?')->execute([
                'Классический набор. Покер',
                'Стартовый набор: 2 GIF. Используется сразу у всех игроков.',
                (int)$src['id']
            ]);
            $default = (int)$src['id'];
        }
    }
    $gifA='/assets/gifs/reaction_player.gif';
    $gifB='/assets/gifs/reaction_opponent.gif';
    $paidCount=(int)$pdo->query('SELECT COUNT(*) FROM combo_gif_sets WHERE price_dice>0')->fetchColumn();
    $packNames=[
        '67Покер — Старт','67Покер — Джекпот','Пак #3 — Азарт','Пак #4 — Победа','Пак #5 — Удача',
        'Пак #6 — Риск','Пак #7 — Огни','Пак #8 — Казино','Пак #9 — Фишки','Пак #10 — Эмоции',
        'Пак #11 — Блеф','Пак #12 — Рояль','Пак #13 — Турнир','Пак #14 — Вечеринка','Пак #15 — Бонус',
        'Пак #16 — Удар','Пак #17 — Вау','Пак #18 — Чемпион','Пак #19 — Премиум','Пак #20 — Финал'
    ];
    for ($i=$paidCount; $i<20; $i++) {
        $name=$packNames[$i] ?? ('Пак #'.($i+1));
        $price=100+(($i%5)*50);
        $pdo->prepare('INSERT INTO combo_gif_sets (name,description,price_dice,positive_self_path,positive_opponent_path,negative_self_path,negative_opponent_path,is_active,sort_order) VALUES (?,?,?,?,?,?,?,?,?)')
            ->execute([$name,'Пак из 3 GIF-реакций. Выбирайте GIF в Мой игровой пак и задавайте частоту 1–5.',$price,$gifA,$gifB,$gifB,$gifA,1,100+$i]);
        $setId=(int)$pdo->lastInsertId();
        $ins=$pdo->prepare('INSERT INTO combo_gif_items (set_id,slot_no,positive_self_path,positive_opponent_path,negative_self_path,negative_opponent_path) VALUES (?,?,?,?,?,?)');
        $ins->execute([$setId,1,$gifA,$gifB,$gifB,$gifA]);
        $ins->execute([$setId,2,$gifB,$gifA,$gifA,$gifB]);
        $ins->execute([$setId,3,$gifA,$gifB,$gifB,$gifA]);
    }
    // Ensure the default pack has its two requested GIFs represented as selectable items.
    if ($default) {
        $cnt=$pdo->prepare('SELECT COUNT(*) FROM combo_gif_items WHERE set_id=?');$cnt->execute([(int)$default]);
        if ((int)$cnt->fetchColumn()===1) {
            $ins=$pdo->prepare('INSERT INTO combo_gif_items (set_id,slot_no,positive_self_path,positive_opponent_path,negative_self_path,negative_opponent_path) VALUES (?,?,?,?,?,?)');
            $ins->execute([(int)$default,2,$gifB,$gifA,$gifA,$gifB]);
        }
    }

    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['combo_gif_delay_seconds','3']);
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version','1.5.26']);
}

/**
 * Читает каталог assets/gifs и возвращает ['имя папки' => ['/assets/gifs/…/файл.gif', …]].
 * Порядок файлов — натуральный, чтобы «giphy (2)» шёл раньше «giphy (10)».
 */
function combo_gif_scan_library(): array
{
    $root = dirname(__DIR__) . '/assets/gifs';
    if (!is_dir($root)) return [];

    $packs = [];
    foreach (scandir($root) ?: [] as $entry) {
        if ($entry === '.' || $entry === '..') continue;
        $dir = $root . '/' . $entry;
        if (!is_dir($dir)) continue;

        $files = [];
        foreach (scandir($dir) ?: [] as $file) {
            if ($file === '.' || $file === '..') continue;
            if (strtolower((string)pathinfo($file, PATHINFO_EXTENSION)) !== 'gif') continue;
            if (!is_file($dir . '/' . $file)) continue;
            $files[] = '/assets/gifs/' . $entry . '/' . $file;
        }
        if (!$files) continue;

        natcasesort($files);
        $packs[$entry] = array_values($files);
    }

    return $packs;
}

/**
 * Прописывает в каталог реальные файлы из assets/gifs.
 *
 * Папка «Starter pack» — бесплатный набор, «Pack N …» — платный набор номер N в порядке
 * sort_order. Один GIF пишется во все четыре слота (мой ход / ход соперника × плюс / минус):
 * что считать победным, а что проигрышным, игрок выбирает сам в «Моём игровом паке».
 * Наборы, для которых папки нет, отключаются, а не показываются с битыми картинками.
 */
function combo_gif_sync_library(PDO $pdo): void
{
    $packs = combo_gif_scan_library();
    if (!$packs) return; // каталог пуст — лучше ничего не трогать, чем обнулить рабочие пути

    $freeFolder = null;
    foreach (array_keys($packs) as $name) {
        if (preg_match('/^\s*(starter|стартов)/iu', $name)) { $freeFolder = $name; break; }
    }

    $paidFolders = [];
    foreach ($packs as $name => $files) {
        if ($name === $freeFolder) continue;
        if (preg_match('/(\d+)/', $name, $match)) $paidFolders[(int)$match[1]] = $files;
    }
    ksort($paidFolders);

    $assignments = [];
    $freeId = (int)$pdo->query('SELECT id FROM combo_gif_sets WHERE price_dice=0 ORDER BY sort_order,id LIMIT 1')->fetchColumn();
    if ($freeId && $freeFolder !== null) $assignments[$freeId] = $packs[$freeFolder];

    // Набор, который уже показывает файлы своей папки, за ней и остаётся: порядок и цену
    // админ меняет свободно. Наборы, загруженные из админки (/gif.php), здесь не участвуют.
    $known = [];
    foreach ($pdo->query("SELECT id, positive_self_path FROM combo_gif_sets WHERE positive_self_path LIKE '/assets/gifs/%'")->fetchAll() as $set) {
        $folder = explode('/', (string)$set['positive_self_path'])[3] ?? '';
        if ($folder !== $freeFolder && isset($packs[$folder]) && !in_array($folder, $known, true)) $known[(int)$set['id']] = $folder;
    }
    $keepState = [];
    foreach ($known as $setId => $folder) {
        $assignments[$setId] = $packs[$folder];
        $keepState[$setId] = true;
        if (preg_match('/(\d+)/', $folder, $match)) unset($paidFolders[(int)$match[1]]);
    }

    $paidIds = $pdo->query("SELECT id FROM combo_gif_sets WHERE price_dice>0 AND positive_self_path NOT LIKE '/gif.php%' ORDER BY sort_order,id")->fetchAll(PDO::FETCH_COLUMN);
    foreach ($paidFolders as $number => $files) {
        $setId = (int)($paidIds[$number - 1] ?? 0);
        if ($setId && !isset($assignments[$setId])) $assignments[$setId] = $files;
    }

    $upsertItem = $pdo->prepare(
        'INSERT INTO combo_gif_items (set_id,slot_no,positive_self_path,positive_opponent_path,negative_self_path,negative_opponent_path,is_active)
         VALUES (?,?,?,?,?,?,1)
         ON DUPLICATE KEY UPDATE positive_self_path=VALUES(positive_self_path),positive_opponent_path=VALUES(positive_opponent_path),
             negative_self_path=VALUES(negative_self_path),negative_opponent_path=VALUES(negative_opponent_path),is_active=1'
    );
    $hideExtraItems = $pdo->prepare('UPDATE combo_gif_items SET is_active=0 WHERE set_id=? AND slot_no>?');
    $updateSet = $pdo->prepare(
        'UPDATE combo_gif_sets SET positive_self_path=?,positive_opponent_path=?,negative_self_path=?,negative_opponent_path=?,is_active=IF(?,is_active,1) WHERE id=?'
    );

    foreach ($assignments as $setId => $files) {
        $files = array_slice($files, 0, 3);
        foreach ($files as $index => $path) {
            // Один и тот же файл во всех четырёх слотах: смысл задаёт игрок, а не пак.
            $upsertItem->execute([$setId, $index + 1, $path, $path, $path, $path]);
        }
        $hideExtraItems->execute([$setId, count($files)]);
        $first = $files[0];
        $second = $files[1] ?? $first;
        $updateSet->execute([$first, $second, $second, $first, isset($keepState[$setId]) ? 1 : 0, $setId]);
    }

    // Наборы без папки не должны висеть в магазине со ссылками на несуществующие файлы.
    if ($assignments) {
        $placeholders = implode(',', array_fill(0, count($assignments), '?'));
        $pdo->prepare("UPDATE combo_gif_sets SET is_active=0 WHERE id NOT IN ($placeholders) AND positive_self_path NOT LIKE '/gif.php%'")
            ->execute(array_keys($assignments));
    }
}

function apply_stage1527_migration(PDO $pdo): void
{
    combo_gif_sync_library($pdo);
    $stamp = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    $stamp->execute(['combo_gif_library_stamp', (string)@filemtime(dirname(__DIR__) . '/assets/gifs')]);
    $stamp->execute(['schema_version', '1.5.27']);
}

/** 1.5.28: карточки героев РефСейл — справочник, коллекции, паки, ставки, журнал. */
function apply_stage1528_migration(PDO $pdo): void
{
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS hero_cards (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            code VARCHAR(48) NOT NULL,
            faction VARCHAR(24) NOT NULL,
            combo_key VARCHAR(24) NULL,
            name VARCHAR(60) NOT NULL,
            rarity ENUM('common','rare','epic','legendary') NOT NULL DEFAULT 'common',
            icon VARCHAR(16) NOT NULL DEFAULT '',
            description VARCHAR(180) NOT NULL DEFAULT '',
            sort_order INT NOT NULL DEFAULT 0,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            PRIMARY KEY (id),
            UNIQUE KEY uq_hero_cards_code (code),
            KEY idx_hero_cards_faction (faction,rarity)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS user_hero_cards (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            card_id INT UNSIGNED NOT NULL,
            source VARCHAR(16) NOT NULL DEFAULT 'pack',
            obtained_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            staked_room_id BIGINT UNSIGNED NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uq_user_hero_card (user_id,card_id),
            KEY idx_uhc_staked (staked_room_id),
            CONSTRAINT fk_uhc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_uhc_card FOREIGN KEY (card_id) REFERENCES hero_cards(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS hero_packs (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            opened_at DATETIME NULL,
            has_rare TINYINT(1) NOT NULL DEFAULT 0,
            cards_json VARCHAR(255) NULL,
            PRIMARY KEY (id),
            KEY idx_hero_packs_user (user_id,id),
            CONSTRAINT fk_hero_packs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS hero_card_stakes (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            room_id BIGINT UNSIGNED NOT NULL,
            user_id BIGINT UNSIGNED NOT NULL,
            card_id INT UNSIGNED NOT NULL,
            combo_key VARCHAR(24) NOT NULL,
            luck_pct TINYINT UNSIGNED NOT NULL DEFAULT 0,
            luck_school_used TINYINT(1) NOT NULL DEFAULT 0,
            luck_main_used TINYINT(1) NOT NULL DEFAULT 0,
            luck_fired TINYINT UNSIGNED NOT NULL DEFAULT 0,
            status ENUM('active','won','lost','returned') NOT NULL DEFAULT 'active',
            transferred_to BIGINT UNSIGNED NULL,
            burned TINYINT(1) NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            settled_at DATETIME NULL,
            PRIMARY KEY (id),
            KEY idx_stakes_room (room_id,status),
            KEY idx_stakes_user (user_id,status),
            CONSTRAINT fk_stakes_card FOREIGN KEY (card_id) REFERENCES hero_cards(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS hero_card_log (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            card_id INT UNSIGNED NOT NULL,
            action VARCHAR(20) NOT NULL,
            room_id BIGINT UNSIGNED NULL,
            pack_id BIGINT UNSIGNED NULL,
            other_user_id BIGINT UNSIGNED NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_hero_log_user (user_id,id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    if (!database_column_exists($pdo, 'users', 'hero_collector_at')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN hero_collector_at DATETIME NULL");
    }
    if (!database_column_exists($pdo, 'game_rooms', 'card_stakes')) {
        $pdo->exec("ALTER TABLE game_rooms ADD COLUMN card_stakes TINYINT(1) NOT NULL DEFAULT 0 AFTER ruleset");
    }
    hero_sync_catalog($pdo);
    // Эффект ника за полную коллекцию: в магазине не продаётся (is_active=0), выдаётся наградой.
    $exists = (int)$pdo->query("SELECT COUNT(*) FROM nickname_colors WHERE effect='collector'")->fetchColumn();
    if ($exists === 0) {
        $pdo->prepare("INSERT INTO nickname_colors (name,description,badge,hex_color,secondary_color,tertiary_color,effect,price_dice,rarity,is_active,sort_order) VALUES (?,?,?,?,?,?,?,0,'mythic',0,999)")
            ->execute([HERO_COLLECTOR_STYLE, 'Награда за полную коллекцию карт героев.', 'Коллекция', '#FFE08A', '#3CE0A0', '#FFFFFF', 'collector']);
    }
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version', '1.5.28']);
}

/**
 * 1.5.29 — турниры: жизненный цикл, сетка, матчи за закрытыми столами, призы.
 * Старые турниры (только запись, без игры) закрываются с возвратом взносов.
 */
function apply_stage1529_migration(PDO $pdo): void
{
    $fresh = !database_column_exists($pdo, 'tournaments', 'format');
    $tCols = [
        'format' => "VARCHAR(8) NOT NULL DEFAULT 'cup' AFTER description",
        'min_players' => "SMALLINT UNSIGNED NOT NULL DEFAULT 4 AFTER max_players",
        'checkin_minutes' => "SMALLINT UNSIGNED NOT NULL DEFAULT 15 AFTER min_players",
        'match_rounds' => "TINYINT UNSIGNED NOT NULL DEFAULT 12 AFTER checkin_minutes",
        'final_best_of' => "TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER match_rounds",
        'turn_seconds' => "SMALLINT UNSIGNED NOT NULL DEFAULT 45 AFTER final_best_of",
        'rake_percent' => "TINYINT UNSIGNED NOT NULL DEFAULT 10 AFTER reward_dice",
        'prize_scheme' => "VARCHAR(255) NULL AFTER rake_percent",
        'prize_table' => "VARCHAR(500) NULL AFTER prize_scheme",
        'bracket_size' => "SMALLINT UNSIGNED NOT NULL DEFAULT 0",
        'players_count' => "SMALLINT UNSIGNED NOT NULL DEFAULT 0",
        'fees_total' => "BIGINT NOT NULL DEFAULT 0",
        'rake_total' => "BIGINT NOT NULL DEFAULT 0",
        'prize_pool' => "BIGINT NOT NULL DEFAULT 0",
        'started_at' => "DATETIME NULL",
        'finished_at' => "DATETIME NULL",
        'champion_id' => "BIGINT UNSIGNED NULL",
        'template_id' => "INT UNSIGNED NULL",
        'cancel_reason' => "VARCHAR(255) NULL",
    ];
    foreach ($tCols as $col => $def) {
        if (!database_column_exists($pdo, 'tournaments', $col)) $pdo->exec("ALTER TABLE tournaments ADD COLUMN $col $def");
    }
    if ($fresh) {
        $pdo->exec("ALTER TABLE tournaments MODIFY status VARCHAR(16) NOT NULL DEFAULT 'draft'");
        $pdo->exec("UPDATE tournaments SET status='announced' WHERE status='scheduled'");
    }
    if (!database_index_exists($pdo, 'tournaments', 'idx_tournaments_template')) {
        $pdo->exec('ALTER TABLE tournaments ADD KEY idx_tournaments_template (template_id,status)');
    }
    $eCols = [
        'status' => "VARCHAR(16) NOT NULL DEFAULT 'registered' AFTER user_id",
        'seed' => "SMALLINT UNSIGNED NULL AFTER status",
        'checked_in_at' => "DATETIME NULL",
        'fee_paid' => "BIGINT NOT NULL DEFAULT 0",
        'refund_coins' => "BIGINT NOT NULL DEFAULT 0",
        'place' => "SMALLINT UNSIGNED NULL",
        'prize_coins' => "BIGINT NOT NULL DEFAULT 0",
        'prize_dice' => "INT UNSIGNED NOT NULL DEFAULT 0",
        'eliminated_round' => "TINYINT UNSIGNED NULL",
        'rating_bonus' => "INT NOT NULL DEFAULT 0",
        'reg_ip' => "VARCHAR(45) NULL",
    ];
    foreach ($eCols as $col => $def) {
        if (!database_column_exists($pdo, 'tournament_entries', $col)) $pdo->exec("ALTER TABLE tournament_entries ADD COLUMN $col $def");
    }
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS tournament_matches (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            tournament_id BIGINT UNSIGNED NOT NULL,
            round_no TINYINT UNSIGNED NOT NULL,
            slot_no SMALLINT UNSIGNED NOT NULL,
            player1_id BIGINT UNSIGNED NULL,
            player2_id BIGINT UNSIGNED NULL,
            seed1 SMALLINT UNSIGNED NULL,
            seed2 SMALLINT UNSIGNED NULL,
            winner_id BIGINT UNSIGNED NULL,
            loser_id BIGINT UNSIGNED NULL,
            next_match_id BIGINT UNSIGNED NULL,
            next_slot TINYINT UNSIGNED NULL,
            feeders_done TINYINT UNSIGNED NOT NULL DEFAULT 0,
            room_id BIGINT UNSIGNED NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'pending',
            result_reason VARCHAR(16) NOT NULL DEFAULT 'normal',
            score1 INT NULL,
            score2 INT NULL,
            best_of TINYINT UNSIGNED NOT NULL DEFAULT 1,
            wins1 TINYINT UNSIGNED NOT NULL DEFAULT 0,
            wins2 TINYINT UNSIGNED NOT NULL DEFAULT 0,
            game_no TINYINT UNSIGNED NOT NULL DEFAULT 1,
            ready_deadline_at DATETIME NULL,
            p1_ready_at DATETIME NULL,
            p2_ready_at DATETIME NULL,
            stuck_flagged TINYINT(1) NOT NULL DEFAULT 0,
            started_at DATETIME NULL,
            finished_at DATETIME NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uq_tmatch_slot (tournament_id,round_no,slot_no),
            KEY idx_tmatch_status (tournament_id,status),
            KEY idx_tmatch_p1 (player1_id,status),
            KEY idx_tmatch_p2 (player2_id,status),
            KEY idx_tmatch_room (room_id),
            CONSTRAINT fk_tmatch_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS tournament_log (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            tournament_id BIGINT UNSIGNED NOT NULL,
            match_id BIGINT UNSIGNED NULL,
            user_id BIGINT UNSIGNED NULL,
            event VARCHAR(32) NOT NULL,
            amount BIGINT NOT NULL DEFAULT 0,
            details VARCHAR(500) NOT NULL DEFAULT '',
            admin_id BIGINT UNSIGNED NULL,
            admin_name VARCHAR(80) NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_tlog_tournament (tournament_id,id),
            KEY idx_tlog_user (user_id,event)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS tournament_templates (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(100) NOT NULL,
            description VARCHAR(255) NOT NULL DEFAULT '',
            format VARCHAR(8) NOT NULL DEFAULT 'sitgo',
            max_players SMALLINT UNSIGNED NOT NULL DEFAULT 4,
            min_players SMALLINT UNSIGNED NOT NULL DEFAULT 4,
            entry_fee BIGINT NOT NULL DEFAULT 0,
            prize_coins BIGINT NOT NULL DEFAULT 0,
            reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
            rake_percent TINYINT UNSIGNED NOT NULL DEFAULT 10,
            match_rounds TINYINT UNSIGNED NOT NULL DEFAULT 6,
            final_best_of TINYINT UNSIGNED NOT NULL DEFAULT 1,
            turn_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 45,
            checkin_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 15,
            min_rating INT NOT NULL DEFAULT 0,
            accent_color CHAR(7) NOT NULL DEFAULT '#DDBA68',
            is_featured TINYINT(1) NOT NULL DEFAULT 0,
            schedule_days VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5,6,7',
            schedule_time CHAR(5) NOT NULL DEFAULT '21:00',
            publish_hours SMALLINT UNSIGNED NOT NULL DEFAULT 24,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    if (!database_column_exists($pdo, 'game_rooms', 'tournament_match_id')) {
        $pdo->exec('ALTER TABLE game_rooms ADD COLUMN tournament_match_id BIGINT UNSIGNED NULL, ADD KEY idx_rooms_tmatch (tournament_match_id)');
    }
    if (!database_column_exists($pdo, 'game_rooms', 'turn_seconds')) {
        $pdo->exec('ALTER TABLE game_rooms ADD COLUMN turn_seconds SMALLINT UNSIGNED NULL');
    }

    if ($fresh) {
        // Старые турниры были только записью: взносы списывались, игры и призов не было.
        // Текущие закрываем как «Отменён» и возвращаем взносы — ровно один раз (refund_coins).
        $old = $pdo->query("SELECT * FROM tournaments WHERE status IN ('announced','registration','running')")->fetchAll();
        foreach ($old as $t) {
            $pdo->beginTransaction();
            try {
                $entries = $pdo->prepare("SELECT * FROM tournament_entries WHERE tournament_id=? AND refund_coins=0 FOR UPDATE");
                $entries->execute([(int)$t['id']]);
                foreach ($entries->fetchAll() as $e) {
                    $fee = max(0, (int)$t['entry_fee']);
                    $pdo->prepare("UPDATE tournament_entries SET status='refunded',fee_paid=?,refund_coins=? WHERE id=?")->execute([$fee, $fee, (int)$e['id']]);
                    if ($fee > 0) $pdo->prepare('UPDATE users SET coins=coins+? WHERE id=?')->execute([$fee, (int)$e['user_id']]);
                    $pdo->prepare('INSERT INTO tournament_log (tournament_id,user_id,event,amount,details) VALUES (?,?,?,?,?)')
                        ->execute([(int)$t['id'], (int)$e['user_id'], 'refund', $fee, 'Обновление турниров']);
                    create_notification($pdo, (int)$e['user_id'], 'tournament_cancel', 'Взнос возвращён', 'Турниры обновились: «' . $t['title'] . '» закрыт, взнос ' . number_format($fee, 0, ',', ' ') . ' вернулся на счёт.', '/tournaments.php', 'tmigrate:' . (int)$t['id'] . ':' . (int)$e['user_id']);
                }
                $pdo->prepare("UPDATE tournaments SET status='cancelled',cancel_reason=?,finished_at=NOW() WHERE id=?")
                    ->execute(['Турниры обновились: старая запись закрыта, взносы возвращены.', (int)$t['id']]);
                $pdo->commit();
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $e;
            }
        }
        $pdo->exec("UPDATE tournament_entries e JOIN tournaments t ON t.id=e.tournament_id SET e.status='withdrawn' WHERE t.status IN ('finished','cancelled') AND e.status='registered'");

        // Быстрые турниры: всегда открыт один на 4 и один на 8 игроков
        $hasTpl = (int)$pdo->query('SELECT COUNT(*) FROM tournament_templates')->fetchColumn();
        if ($hasTpl === 0) {
            $tpl = $pdo->prepare('INSERT INTO tournament_templates (title,description,format,max_players,min_players,entry_fee,prize_coins,rake_percent,match_rounds,turn_seconds,accent_color) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
            $tpl->execute(['Быстрый на 4', 'Стартует, как только соберутся четверо. Матчи по 6 раундов.', 'sitgo', 4, 4, 100, 0, 10, 6, 45, '#3CE0A0']);
            $tpl->execute(['Быстрый на 8', 'Восемь игроков, три раунда сетки. Матчи по 6 раундов.', 'sitgo', 8, 8, 250, 0, 10, 6, 45, '#7FB2FF']);
        }
    }
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version', '1.5.29']);
}

/**
 * 1.5.30 — призы турниров: вещи (с доставкой по Москве или по России и Беларуси)
 * и паки карт героев по местам; бонусные паки вне недельной очереди; заявки на доставку.
 */
function apply_stage1530_migration(PDO $pdo): void
{
    foreach (['tournaments', 'tournament_templates'] as $table) {
        if (!database_column_exists($pdo, $table, 'special_prizes')) $pdo->exec("ALTER TABLE $table ADD COLUMN special_prizes TEXT NULL");
        if (!database_column_exists($pdo, $table, 'prize_region')) $pdo->exec("ALTER TABLE $table ADD COLUMN prize_region VARCHAR(8) NOT NULL DEFAULT ''");
    }
    if (!database_column_exists($pdo, 'tournament_entries', 'prize_packs')) $pdo->exec('ALTER TABLE tournament_entries ADD COLUMN prize_packs SMALLINT UNSIGNED NOT NULL DEFAULT 0');
    if (!database_column_exists($pdo, 'tournament_entries', 'prize_item')) $pdo->exec('ALTER TABLE tournament_entries ADD COLUMN prize_item VARCHAR(160) NULL');
    if (!database_column_exists($pdo, 'hero_packs', 'source')) $pdo->exec("ALTER TABLE hero_packs ADD COLUMN source VARCHAR(12) NOT NULL DEFAULT 'weekly'");
    if (!database_column_exists($pdo, 'hero_packs', 'source_ref')) $pdo->exec('ALTER TABLE hero_packs ADD COLUMN source_ref VARCHAR(64) NULL');
    if (!database_index_exists($pdo, 'hero_packs', 'idx_hero_packs_source')) $pdo->exec('ALTER TABLE hero_packs ADD KEY idx_hero_packs_source (user_id,source,id)');
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS tournament_prize_claims (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            tournament_id BIGINT UNSIGNED NOT NULL,
            user_id BIGINT UNSIGNED NOT NULL,
            place SMALLINT UNSIGNED NOT NULL,
            prize_title VARCHAR(120) NOT NULL,
            prize_image VARCHAR(40) NULL,
            region VARCHAR(8) NOT NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'contacts',
            recipient VARCHAR(120) NULL,
            phone VARCHAR(32) NULL,
            country VARCHAR(16) NULL,
            city VARCHAR(80) NULL,
            address VARCHAR(255) NULL,
            comment VARCHAR(255) NULL,
            track VARCHAR(80) NULL,
            admin_note VARCHAR(255) NULL,
            contacts_at DATETIME NULL,
            sent_at DATETIME NULL,
            closed_at DATETIME NULL,
            wiped_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_tpc_user (user_id,status),
            KEY idx_tpc_status (status,id),
            KEY idx_tpc_tournament (tournament_id),
            CONSTRAINT fk_tpc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version', '1.5.30']);
}

/**
 * 1.5.31 — срок действия призов: вещь нужно забрать (указать адрес), а призовой пак —
 * открыть до даты, которую задаёт администратор. Просроченное сгорает.
 */
function apply_stage1531_migration(PDO $pdo): void
{
    if (!database_column_exists($pdo, 'tournament_prize_claims', 'expires_at')) $pdo->exec('ALTER TABLE tournament_prize_claims ADD COLUMN expires_at DATETIME NULL AFTER status');
    if (!database_column_exists($pdo, 'tournament_prize_claims', 'reminded_at')) $pdo->exec('ALTER TABLE tournament_prize_claims ADD COLUMN reminded_at DATETIME NULL AFTER expires_at');
    if (!database_column_exists($pdo, 'hero_packs', 'expires_at')) $pdo->exec('ALTER TABLE hero_packs ADD COLUMN expires_at DATETIME NULL');
    if (!database_index_exists($pdo, 'hero_packs', 'idx_hero_packs_expires')) $pdo->exec('ALTER TABLE hero_packs ADD KEY idx_hero_packs_expires (expires_at)');
    if (!database_index_exists($pdo, 'tournament_prize_claims', 'idx_tpc_expires')) $pdo->exec('ALTER TABLE tournament_prize_claims ADD KEY idx_tpc_expires (status,expires_at)');
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version', '1.5.31']);
}

/**
 * 1.5.32 — очередь push-уведомлений: важное из игры (призы, сроки, «матч готов»)
 * уходит на телефон через RefSale.
 */
function apply_stage1532_migration(PDO $pdo): void
{
    $pdo->exec("CREATE TABLE IF NOT EXISTS push_outbox (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        event_key VARCHAR(120) NOT NULL,
        title VARCHAR(120) NOT NULL,
        body VARCHAR(255) NOT NULL DEFAULT '',
        url VARCHAR(255) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME NOT NULL,
        next_try_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
        lock_token CHAR(16) NULL,
        locked_until DATETIME NULL,
        sent_at DATETIME NULL,
        UNIQUE KEY uq_push_event (user_id,event_key),
        KEY idx_push_pending (sent_at,next_try_at),
        KEY idx_push_lock (lock_token)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version', '1.5.32']);
}

/** 1.5.33 — бонусы на обороте карт героев. */
/**
 * Боевая колода: на стол ставят до пяти карт. Строки ставок те же (по одной на
 * карту), нужен только индекс для «сколько карт выиграно». Новое знакомство с
 * игрой один раз показывается всем: правила карт изменились.
 */
function apply_stage1534_migration(PDO $pdo): void
{
    $has = $pdo->query("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='hero_card_stakes' AND index_name='idx_stakes_transferred'");
    if ((int)$has->fetchColumn() === 0) $pdo->exec('ALTER TABLE hero_card_stakes ADD KEY idx_stakes_transferred (transferred_to,status)');
    $pdo->exec('UPDATE users SET tutorial_seen=0 WHERE is_bot=0');
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')->execute(['schema_version', '1.5.34']);
}

/**
 * 1.5.40: тренировка на картах против ИИ, зрители за чужими столами и «пригласи друга».
 */
function apply_stage1540_migration(PDO $pdo): void
{
    $has = $pdo->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='game_rooms' AND column_name='card_training'");
    if ((int)$has->fetchColumn() === 0) $pdo->exec('ALTER TABLE game_rooms ADD COLUMN card_training TINYINT(1) NOT NULL DEFAULT 0 AFTER card_stakes');
    // Кто сейчас смотрит стол и за кого болеет
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS room_spectators (
            room_id BIGINT UNSIGNED NOT NULL,
            user_id BIGINT UNSIGNED NOT NULL,
            supports_user_id BIGINT UNSIGNED NULL,
            joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_action_at DATETIME(3) NULL,
            PRIMARY KEY (room_id,user_id),
            KEY idx_room_spectators_seen (room_id,last_seen),
            KEY idx_room_spectators_last (last_seen),
            CONSTRAINT fk_room_spectators_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
            CONSTRAINT fk_room_spectators_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    // Личная ссылка игрока и те, кто по ней пришёл. invited_id уникален: одного друга засчитываем один раз
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS referral_codes (
            user_id BIGINT UNSIGNED NOT NULL,
            code VARCHAR(16) NOT NULL,
            clicks INT UNSIGNED NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id),
            UNIQUE KEY uq_referral_code (code),
            CONSTRAINT fk_referral_codes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS referrals (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            inviter_id BIGINT UNSIGNED NOT NULL,
            invited_id BIGINT UNSIGNED NOT NULL,
            status ENUM('waiting','paid','limit','same_device') NOT NULL DEFAULT 'waiting',
            packs TINYINT UNSIGNED NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            paid_at DATETIME NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uq_referral_invited (invited_id),
            KEY idx_referrals_inviter (inviter_id,status,paid_at),
            CONSTRAINT fk_referrals_inviter FOREIGN KEY (inviter_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_referrals_invited FOREIGN KEY (invited_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')->execute(['schema_version', '1.5.40']);
    apply_stage1541_migration($pdo);
}

/** 1.5.41: кто уже закрыл карточку прошлого хода (следующий бросок ждёт всех, см. turn_hold_seen). */
function apply_stage1541_migration(PDO $pdo): void
{
    $has = $pdo->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='game_rooms' AND column_name='celebration_seen'");
    if ((int)$has->fetchColumn() === 0) $pdo->exec("ALTER TABLE game_rooms ADD COLUMN celebration_seen VARCHAR(190) NOT NULL DEFAULT '' AFTER celebration_until");
    // Когда аватар последний раз сверяли с RefSale (includes/avatars.php)
    $has = $pdo->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='avatar_checked_at'");
    if ((int)$has->fetchColumn() === 0) $pdo->exec('ALTER TABLE users ADD COLUMN avatar_checked_at DATETIME NULL AFTER avatar');
    // Награды, которые игрок ещё не распаковал (includes/rewards.php)
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS reward_reveals (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            kind VARCHAR(20) NOT NULL,
            title VARCHAR(120) NOT NULL,
            message VARCHAR(255) NOT NULL DEFAULT '',
            items_json TEXT NOT NULL,
            link_url VARCHAR(255) NOT NULL DEFAULT '',
            link_label VARCHAR(40) NOT NULL DEFAULT '',
            event_key VARCHAR(100) NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            seen_at DATETIME NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uq_reward_event (user_id, event_key),
            KEY idx_reward_pending (user_id, seen_at, id),
            KEY idx_reward_created (created_at),
            CONSTRAINT fk_reward_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')->execute(['schema_version', '1.5.41']);
}

/** Сила карт: помогают каждому броску; карты 4, 5 и 6 реже, чем 1, 2 и 3. */
function apply_stage1542_migration(PDO $pdo): void
{
    $has = $pdo->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='hero_card_stakes' AND column_name='helped'");
    if ((int)$has->fetchColumn() === 0) $pdo->exec('ALTER TABLE hero_card_stakes ADD COLUMN helped SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER luck_fired');

    // Меняются только прежние значения по умолчанию: то, что настроили в админке, остаётся
    $defaults = hero_balance_defaults();
    $old = ['hero_luck_cap' => 48, 'hero_base_common' => 10, 'hero_base_rare' => 16, 'hero_base_epic' => 24, 'hero_base_legendary' => 20,
        'hero_support_common' => 3, 'hero_support_rare' => 5, 'hero_support_epic' => 7,
        'hero_deck_common' => 6, 'hero_deck_rare' => 9, 'hero_deck_epic' => 12, 'hero_deck_legendary' => 12];
    $stmt = $pdo->prepare('UPDATE settings SET setting_value=? WHERE setting_key=? AND setting_value=?');
    foreach ($old as $key => $was) $stmt->execute([(string)$defaults[$key], $key, (string)$was]);

    // Редкость только растёт: карта, которая уже есть у игрока, становится ценнее
    $rank = ['common' => 1, 'rare' => 2, 'epic' => 3];
    $rarity = ['care_mask' => ['common', 'rare'], 'perfume_flacon' => ['common', 'rare'], 'perfume_neroli' => ['common', 'rare'], 'perfume_patchouli' => ['rare', 'epic'],
        'clocks_hodiki' => ['common', 'rare'], 'clocks_cuckoo' => ['common', 'epic'], 'clocks_painter' => ['rare', 'epic']];
    $stmt = $pdo->prepare('UPDATE hero_cards SET rarity=?, sort_order=sort_order+? WHERE code=? AND rarity=?');
    foreach ($rarity as $code => [$was, $now]) $stmt->execute([$now, ($rank[$now] - $rank[$was]) * 10, $code, $was]);

    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')->execute(['schema_version', '1.5.42']);
}

function apply_stage1533_migration(PDO $pdo): void
{
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS hero_perks (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            card_id INT UNSIGNED NOT NULL,
            title VARCHAR(60) NOT NULL,
            shop VARCHAR(60) NOT NULL DEFAULT '',
            description VARCHAR(300) NOT NULL DEFAULT '',
            code_text VARCHAR(64) NOT NULL DEFAULT '',
            image VARCHAR(40) NOT NULL DEFAULT '',
            valid_until DATETIME NULL,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            replaced_at DATETIME NULL,
            PRIMARY KEY (id),
            KEY idx_hero_perks_card (card_id,is_active)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    // Одна строка на игрока и карту: бонус с карты достаётся игроку один раз
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS hero_perk_grants (
            user_id BIGINT UNSIGNED NOT NULL,
            card_id INT UNSIGNED NOT NULL,
            perk_id INT UNSIGNED NOT NULL,
            granted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            opened_at DATETIME NULL,
            PRIMARY KEY (user_id,card_id),
            KEY idx_hero_perk_grants_perk (perk_id),
            CONSTRAINT fk_perk_grants_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['schema_version', '1.5.33']);
}

/**
 * Добавили или убрали папку пака — время изменения каталога assets/gifs меняется.
 * Одна проверка stat на запрос, полное пересканирование только когда что-то поменялось.
 */
function combo_gif_refresh_if_changed(PDO $pdo, ?string $storedStamp = null): void
{
    $stamp = (string)@filemtime(dirname(__DIR__) . '/assets/gifs');
    if ($stamp === '') return;

    if ($storedStamp === null) {
        $stmt = $pdo->prepare('SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1');
        $stmt->execute(['combo_gif_library_stamp']);
        $storedStamp = (string)$stmt->fetchColumn();
    }
    if ($storedStamp === $stamp) return;

    combo_gif_sync_library($pdo);
    $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)')
        ->execute(['combo_gif_library_stamp', $stamp]);
}

function run_migrations(): void
{
    static $done = false;
    if ($done) return;
    $done = true;

    $config = app_config();
    if (($config['installed'] ?? false) !== true) return;
    $pdo = db();

    try {
        // One query on every request: the schema version and the reactions stamp together
        $stamps = $pdo->query("SELECT setting_key, setting_value FROM settings WHERE setting_key IN ('schema_version','combo_gif_library_stamp')")
            ->fetchAll(PDO::FETCH_KEY_PAIR);
        $installedVersion = (string)(($stamps['schema_version'] ?? '') ?: '0.0.0');
        if(version_compare($installedVersion,'1.5.42','>=')){combo_gif_refresh_if_changed($pdo, (string)($stamps['combo_gif_library_stamp'] ?? ''));return;}
        if(version_compare($installedVersion,'1.5.41','>=')){apply_stage1542_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.40','>=')){apply_stage1541_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.34','>=')){apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.33','>=')){apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.32','>=')){apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.31','>=')){apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.30','>=')){apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.29','>=')){apply_stage1530_migration($pdo);apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.28','>=')){apply_stage1529_migration($pdo);apply_stage1530_migration($pdo);apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.27','>=')){apply_stage1528_migration($pdo);apply_stage1529_migration($pdo);apply_stage1530_migration($pdo);apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.26','>=')){apply_stage1527_migration($pdo);apply_stage1528_migration($pdo);apply_stage1529_migration($pdo);apply_stage1530_migration($pdo);apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.25','>=')){apply_stage1526_migration($pdo);apply_stage1527_migration($pdo);apply_stage1528_migration($pdo);apply_stage1529_migration($pdo);apply_stage1530_migration($pdo);apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.21','>=')){apply_stage1525_migration($pdo);apply_stage1526_migration($pdo);apply_stage1527_migration($pdo);apply_stage1528_migration($pdo);apply_stage1529_migration($pdo);apply_stage1530_migration($pdo);apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.13','>=')){apply_stage1520_migration($pdo);apply_stage1525_migration($pdo);apply_stage1526_migration($pdo);apply_stage1527_migration($pdo);apply_stage1528_migration($pdo);apply_stage1529_migration($pdo);apply_stage1530_migration($pdo);apply_stage1531_migration($pdo);apply_stage1532_migration($pdo);apply_stage1533_migration($pdo);apply_stage1534_migration($pdo);apply_stage1540_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.7','>=')){apply_stage1513_migration($pdo);apply_stage1520_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.3','>=')){apply_stage157_migration($pdo);apply_stage1513_migration($pdo);apply_stage1520_migration($pdo);return;}
        if(version_compare($installedVersion,'1.5.0','>=')){apply_stage153_migration($pdo);apply_stage157_migration($pdo);apply_stage1513_migration($pdo);apply_stage1520_migration($pdo);return;}
        if (version_compare($installedVersion, '1.4.0', '>=')) {
            apply_stage4_migration($pdo);
            $release = $pdo->prepare('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
            $release->execute(['schema_version','1.5.0']);
            apply_stage153_migration($pdo);
            apply_stage157_migration($pdo);
            apply_stage1513_migration($pdo);
            apply_stage1520_migration($pdo);
            return;
        }
        if (version_compare($installedVersion, '1.0.0', '>=')) {
            apply_stage3_migration($pdo);
            apply_stage4_migration($pdo);
            $release = $pdo->prepare('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
            $release->execute(['schema_version','1.5.0']);
            apply_stage153_migration($pdo);
            apply_stage157_migration($pdo);
            apply_stage1513_migration($pdo);
            apply_stage1520_migration($pdo);
            return;
        }
    } catch (Throwable $ignored) {
        $installedVersion = '0.0.0';
    }

    if (!database_column_exists($pdo, 'users', 'nickname_color')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN nickname_color CHAR(7) NOT NULL DEFAULT '#F7F4EA' AFTER bio");
    }
    if (!database_column_exists($pdo, 'users', 'nickname_color_secondary')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN nickname_color_secondary CHAR(7) NOT NULL DEFAULT '#F7F4EA' AFTER nickname_color");
    }
    if (!database_column_exists($pdo, 'users', 'nickname_color_tertiary')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN nickname_color_tertiary CHAR(7) NOT NULL DEFAULT '#F7F4EA' AFTER nickname_color_secondary");
    }
    if (!database_column_exists($pdo, 'users', 'nickname_effect')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN nickname_effect VARCHAR(24) NOT NULL DEFAULT 'solid' AFTER nickname_color_tertiary");
    }
    if (!database_column_exists($pdo, 'users', 'nickname_style_id')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN nickname_style_id INT UNSIGNED NULL AFTER nickname_effect");
    }
    if (!database_column_exists($pdo, 'game_rooms', 'finish_reason')) {
        $pdo->exec("ALTER TABLE game_rooms ADD COLUMN finish_reason VARCHAR(30) NOT NULL DEFAULT 'normal' AFTER finished_at");
    }

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS nickname_colors (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(60) NOT NULL,
            description VARCHAR(180) NOT NULL DEFAULT '',
            badge VARCHAR(40) NOT NULL DEFAULT '',
            hex_color CHAR(7) NOT NULL,
            secondary_color CHAR(7) NOT NULL DEFAULT '#F7F4EA',
            tertiary_color CHAR(7) NOT NULL DEFAULT '#F7F4EA',
            effect VARCHAR(24) NOT NULL DEFAULT 'solid',
            price_dice INT UNSIGNED NOT NULL DEFAULT 0,
            rarity ENUM('common','rare','epic','legendary','mythic') NOT NULL DEFAULT 'common',
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            sort_order INT NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_nickname_colors_sort (is_active, sort_order, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $colorColumns = [
        'description' => "ALTER TABLE nickname_colors ADD COLUMN description VARCHAR(180) NOT NULL DEFAULT '' AFTER name",
        'badge' => "ALTER TABLE nickname_colors ADD COLUMN badge VARCHAR(40) NOT NULL DEFAULT '' AFTER description",
        'secondary_color' => "ALTER TABLE nickname_colors ADD COLUMN secondary_color CHAR(7) NOT NULL DEFAULT '#F7F4EA' AFTER hex_color",
        'tertiary_color' => "ALTER TABLE nickname_colors ADD COLUMN tertiary_color CHAR(7) NOT NULL DEFAULT '#F7F4EA' AFTER secondary_color",
        'effect' => "ALTER TABLE nickname_colors ADD COLUMN effect VARCHAR(24) NOT NULL DEFAULT 'solid' AFTER tertiary_color",
    ];
    foreach ($colorColumns as $column => $sql) {
        if (!database_column_exists($pdo, 'nickname_colors', $column)) $pdo->exec($sql);
    }
    // Expand rarity enum for premium mythic items.
    try { $pdo->exec("ALTER TABLE nickname_colors MODIFY rarity ENUM('common','rare','epic','legendary','mythic') NOT NULL DEFAULT 'common'"); } catch (Throwable $ignored) {}
    if (database_index_exists($pdo, 'nickname_colors', 'uq_nickname_color_hex')) {
        $pdo->exec('ALTER TABLE nickname_colors DROP INDEX uq_nickname_color_hex');
    }
    if (!database_index_exists($pdo, 'nickname_colors', 'idx_nickname_colors_sort')) {
        $pdo->exec('ALTER TABLE nickname_colors ADD KEY idx_nickname_colors_sort (is_active, sort_order, id)');
    }

    // Remember the style equipped in 0.3.0 before upgrading its visual parameters.
    $pdo->exec("UPDATE users u JOIN nickname_colors nc ON nc.hex_color = u.nickname_color SET u.nickname_style_id = nc.id WHERE u.nickname_style_id IS NULL");

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS user_nickname_colors (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            color_id INT UNSIGNED NOT NULL,
            purchased_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_user_nickname_color (user_id, color_id),
            KEY idx_unc_color (color_id),
            CONSTRAINT fk_unc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_unc_color FOREIGN KEY (color_id) REFERENCES nickname_colors(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS abandonment_events (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            room_id BIGINT UNSIGNED NOT NULL,
            leaver_id BIGINT UNSIGNED NOT NULL,
            entry_fee BIGINT NOT NULL DEFAULT 0,
            extra_penalty BIGINT NOT NULL DEFAULT 0,
            reward_pool BIGINT NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_abandon_room_leaver (room_id, leaver_id),
            KEY idx_abandon_leaver_date (leaver_id, created_at),
            CONSTRAINT fk_abandon_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
            CONSTRAINT fk_abandon_leaver FOREIGN KEY (leaver_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS abandonment_rewards (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            event_id BIGINT UNSIGNED NOT NULL,
            recipient_id BIGINT UNSIGNED NOT NULL,
            reward_percent TINYINT UNSIGNED NOT NULL,
            reward_coins BIGINT NOT NULL DEFAULT 0,
            reward_date DATE NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_abandon_event_recipient (event_id, recipient_id),
            KEY idx_abandon_reward_daily (recipient_id, reward_date),
            CONSTRAINT fk_abandon_reward_event FOREIGN KEY (event_id) REFERENCES abandonment_events(id) ON DELETE CASCADE,
            CONSTRAINT fk_abandon_reward_user FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $settings = [
        'leave_penalty_percent' => '50',
        'abandon_reward_first' => '50',
        'abandon_reward_second' => '30',
        'abandon_reward_third' => '10',
        'abandon_reward_daily_limit' => '3',
    ];
    $settingStmt = $pdo->prepare(
        'INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = setting_value'
    );
    foreach ($settings as $key => $value) $settingStmt->execute([$key, $value]);
    $pdo->exec("UPDATE settings SET setting_value = 'Poker Wars' WHERE setting_key = 'site_name'");

    $styles = [
        ['Классический', 'Чистый светлый ник без анимации.', 'БАЗОВЫЙ', '#F7F4EA', '#F7F4EA', '#F7F4EA', 'solid', 0, 'common', 10],
        ['Имперское золото', 'Мягкое движение настоящего золотого блика.', 'PREMIUM', '#FFF1A8', '#D99A2B', '#FFF8D1', 'gold', 250, 'rare', 20],
        ['Красный неон', 'Яркий неоновый контур с живым пульсом.', 'NEON', '#FF496C', '#FFB0C0', '#8A102A', 'neon', 350, 'rare', 30],
        ['Лазурный неон', 'Холодное сияние ночного мегаполиса.', 'NEON', '#45E8FF', '#B9F8FF', '#1660FF', 'neon', 390, 'rare', 40],
        ['Изумрудный поток', 'Переливающийся зелёный градиент.', 'FLOW', '#44F0A7', '#C9FF72', '#13A86B', 'emerald', 450, 'rare', 50],
        ['Северное сияние', 'Плавные волны зелёного, синего и фиолетового.', 'AURORA', '#63FFD5', '#5D8CFF', '#D66BFF', 'aurora', 550, 'epic', 60],
        ['Ледяная корона', 'Мерцающий морозный свет и ледяная кромка.', 'FROST', '#E8FDFF', '#62DFFF', '#7E9BFF', 'ice', 650, 'epic', 70],
        ['Живое пламя', 'Ник будто горит настоящим огнём.', 'FIRE', '#FFF19B', '#FF7A24', '#FF234F', 'fire', 750, 'epic', 80],
        ['Галактика', 'Глубокий космический перелив с сиянием звёзд.', 'SPACE', '#77D7FF', '#A970FF', '#FF5DA2', 'galaxy', 900, 'epic', 90],
        ['Токсичный импульс', 'Кислотное свечение с резким энергетическим ритмом.', 'TOXIC', '#D9FF40', '#3BFF94', '#17B8A0', 'toxic', 1050, 'epic', 100],
        ['Голограмма', 'Хроматический перелив цифровой голограммы.', 'HOLO', '#7CF7FF', '#FF83E7', '#FFE582', 'hologram', 1200, 'legendary', 110],
        ['Королевский пурпур', 'Благородный пурпур с золотым отблеском.', 'ROYAL', '#F1B2FF', '#8B4DFF', '#FFD477', 'royal', 1350, 'legendary', 120],
        ['Плазменный разряд', 'Быстрое движение горячей плазмы.', 'PLASMA', '#B8F4FF', '#4B7BFF', '#FF45E6', 'plasma', 1500, 'legendary', 130],
        ['Радужный джекпот', 'Непрерывный радужный перелив.', 'JACKPOT', '#FF5F6D', '#FFD56B', '#6BFFEA', 'rainbow', 1700, 'legendary', 140],
        ['Кибер-сигнал', 'Цифровое мерцание голубого и малинового.', 'CYBER', '#50F6FF', '#FF4FD8', '#7A5CFF', 'cyber', 1900, 'legendary', 150],
        ['Кровавая луна', 'Тёмно-красный живой отблеск.', 'BLOOD', '#FF8795', '#C51038', '#52000D', 'blood', 2100, 'legendary', 160],
        ['Электрический шторм', 'Молниеносное синее сияние.', 'VOLT', '#F2FFFF', '#48C8FF', '#5A55FF', 'electric', 2350, 'legendary', 170],
        ['Хрустальный свет', 'Чистый блеск огранённого кристалла.', 'CRYSTAL', '#FFFFFF', '#8BE9FF', '#D7A5FF', 'crystal', 2600, 'legendary', 180],
        ['Небесный престол', 'Свет звёзд и сияние высшей лиги.', 'CELESTIAL', '#FFF5BE', '#91D7FF', '#C09BFF', 'celestial', 2900, 'mythic', 190],
        ['Призма удачи', 'Быстрые спектральные блики на каждой букве.', 'PRISM', '#FF8BCB', '#73F4FF', '#FFF084', 'prism', 3250, 'mythic', 200],
        ['Сердце магмы', 'Расплавленный металл и огненные жилы.', 'MAGMA', '#FFF2A0', '#FF6928', '#9D0B00', 'magma', 3650, 'mythic', 210],
        ['Лёд и пламя', 'Контрастный перелив холода и жара.', 'DUAL', '#70E9FF', '#FFFFFF', '#FF4B2B', 'frostfire', 4100, 'mythic', 220],
        ['Бездна', 'Тёмная энергия с редкими фиолетовыми вспышками.', 'VOID', '#B996FF', '#4B1B8F', '#090014', 'void', 4600, 'mythic', 230],
        ['Абсолютная тень', 'Чёрный хром с серебряным краем.', 'EXCLUSIVE', '#F0F2F8', '#4D5363', '#050608', 'shadow', 5200, 'mythic', 240],
    ];
    $styleStmt = $pdo->prepare(
        'INSERT INTO nickname_colors (name, description, badge, hex_color, secondary_color, tertiary_color, effect, price_dice, rarity, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE description=VALUES(description), badge=VALUES(badge), secondary_color=VALUES(secondary_color), tertiary_color=VALUES(tertiary_color), effect=VALUES(effect), price_dice=VALUES(price_dice), rarity=VALUES(rarity), sort_order=VALUES(sort_order), is_active=1'
    );
    foreach ($styles as $style) {
        // Match existing style by name because old installations may retain ids.
        $find = $pdo->prepare('SELECT id FROM nickname_colors WHERE name = ? LIMIT 1');
        $find->execute([$style[0]]);
        $existingId = (int)$find->fetchColumn();
        if ($existingId > 0) {
            $update = $pdo->prepare('UPDATE nickname_colors SET description=?,badge=?,hex_color=?,secondary_color=?,tertiary_color=?,effect=?,price_dice=?,rarity=?,sort_order=?,is_active=1 WHERE id=?');
            $update->execute([$style[1],$style[2],$style[3],$style[4],$style[5],$style[6],$style[7],$style[8],$style[9],$existingId]);
        } else {
            $styleStmt->execute($style);
        }
    }

    // Upgrade styles shipped by 0.3.0 so old installations do not keep cheap flat colors.
    $legacyStyles = [
        ['Королевское золото','Живой золотой перелив старой королевской коллекции.','ROYAL GOLD','#FFF0A6','#C98524','#FFF8D0','gold',320,'rare',25],
        ['Рубиновый блеск','Глубокий рубиновый градиент с мягким сиянием.','RUBY','#FF8798','#D61743','#6E061B','blood',420,'rare',35],
        ['Изумрудный стол','Изумрудный поток в цветах премиального сукна.','EMERALD','#65FFC0','#27C982','#08734D','emerald',490,'rare',45],
        ['Сапфировая ночь','Холодный сапфировый космический перелив.','SAPPHIRE','#8EEBFF','#3B7CFF','#5732C8','galaxy',620,'epic',55],
        ['Аметист','Пурпурное сияние огранённого аметиста.','AMETHYST','#F0B2FF','#A04EFF','#54207C','royal',690,'epic',65],
        ['Ледяной бросок','Морозное сияние с движущимся ледяным бликом.','ICE','#F3FFFF','#69E6FF','#628CFF','ice',790,'epic',75],
        ['Пламя войны','Живой огонь для самых агрессивных игроков.','WAR FIRE','#FFF3A0','#FF7A25','#D8162E','fire',890,'legendary',85],
    ];
    $legacyUpdate = $pdo->prepare('UPDATE nickname_colors SET description=?,badge=?,hex_color=?,secondary_color=?,tertiary_color=?,effect=?,price_dice=?,rarity=?,sort_order=?,is_active=1 WHERE name=?');
    foreach ($legacyStyles as $legacy) {
        $legacyUpdate->execute([$legacy[1],$legacy[2],$legacy[3],$legacy[4],$legacy[5],$legacy[6],$legacy[7],$legacy[8],$legacy[9],$legacy[0]]);
    }

    // Apply the upgraded animation to styles that were already equipped.
    $pdo->exec("UPDATE users u JOIN nickname_colors nc ON nc.id = u.nickname_style_id SET u.nickname_color=nc.hex_color,u.nickname_color_secondary=nc.secondary_color,u.nickname_color_tertiary=nc.tertiary_color,u.nickname_effect=nc.effect");
    // Keep manually assigned colors valid when no catalog style can be identified.
    $pdo->exec("UPDATE users SET nickname_color_secondary = nickname_color WHERE nickname_style_id IS NULL AND nickname_color_secondary = '#F7F4EA' AND nickname_color <> '#F7F4EA'");
    $pdo->exec("UPDATE users SET nickname_color_tertiary = nickname_color WHERE nickname_style_id IS NULL AND nickname_color_tertiary = '#F7F4EA' AND nickname_color <> '#F7F4EA'");

    // Poker Wars 0.5.0: selectable match length, zero starting rating, payments and lobby systems.
    if (!database_column_exists($pdo, 'game_rooms', 'total_rounds')) {
        $pdo->exec("ALTER TABLE game_rooms ADD COLUMN total_rounds TINYINT UNSIGNED NOT NULL DEFAULT 12 AFTER entry_fee");
    }
    if (!database_column_exists($pdo, 'payment_orders', 'provider_payload')) {
        $pdo->exec("ALTER TABLE payment_orders ADD COLUMN provider_payload MEDIUMTEXT NULL AFTER provider_payment_id");
    }
    try { $pdo->exec("ALTER TABLE users MODIFY rating INT NOT NULL DEFAULT 0"); } catch (Throwable $ignored) {}
    // Accounts that still have the legacy untouched starting value are moved to the new zero start.
    $pdo->exec("UPDATE users SET rating = 0 WHERE rating = 1000 AND wins = 0 AND losses = 0");

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS daily_task_claims (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            task_key VARCHAR(40) NOT NULL,
            claim_date DATE NOT NULL,
            reward_coins BIGINT NOT NULL DEFAULT 0,
            reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_daily_task_claim (user_id, task_key, claim_date),
            KEY idx_daily_task_user_date (user_id, claim_date),
            CONSTRAINT fk_daily_task_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS tournaments (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(100) NOT NULL,
            description VARCHAR(255) NOT NULL DEFAULT '',
            starts_at DATETIME NOT NULL,
            max_players INT UNSIGNED NOT NULL DEFAULT 32,
            entry_fee BIGINT NOT NULL DEFAULT 0,
            prize_coins BIGINT NOT NULL DEFAULT 0,
            min_rating INT NOT NULL DEFAULT 0,
            status ENUM('scheduled','registration','running','finished','cancelled') NOT NULL DEFAULT 'registration',
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_tournaments_status_start (status, starts_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS tournament_entries (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            tournament_id BIGINT UNSIGNED NOT NULL,
            user_id BIGINT UNSIGNED NOT NULL,
            joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_tournament_user (tournament_id, user_id),
            KEY idx_tournament_entries_user (user_id),
            CONSTRAINT fk_tournament_entry_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
            CONSTRAINT fk_tournament_entry_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $paymentSettings = [
        'payment_yookassa_enabled' => '0',
        'payment_yookassa_shop_id' => '',
        'payment_yookassa_secret_key' => '',
        'payment_yookassa_receipt_enabled' => '0',
        'payment_yookassa_accept_test' => '0',
        'payment_yookassa_vat_code' => '1',
        'payment_webmoney_enabled' => '0',
        'payment_webmoney_purse' => '',
        'payment_webmoney_secret_key' => '',
        'payment_webmoney_signature_method' => 'SHA256',
        'payment_webmoney_accept_test' => '0',
    ];
    foreach ($paymentSettings as $key => $value) $settingStmt->execute([$key, $value]);

    $tournamentCount = (int)$pdo->query("SELECT COUNT(*) FROM tournaments WHERE status IN ('scheduled','registration','running')")->fetchColumn();
    if ($tournamentCount === 0) {
        $insertTournament = $pdo->prepare(
            "INSERT INTO tournaments (title,description,starts_at,max_players,entry_fee,prize_coins,min_rating,status)
             VALUES (?,?,DATE_ADD(NOW(), INTERVAL ? DAY),?,?,?,?, 'registration')"
        );
        $insertTournament->execute(['Кубок новичков','Быстрый турнир для игроков стартовой лиги.',2,32,250,15000,0]);
        $insertTournament->execute(['Золотой бросок','Премиальный вечерний турнир с повышенным призовым фондом.',5,64,1000,75000,300]);
    }

    // Poker Wars 0.6.0: premium navigation, protected admin route and editable league rewards.
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS league_definitions (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            league_key VARCHAR(32) NOT NULL,
            name VARCHAR(80) NOT NULL,
            short_name VARCHAR(40) NOT NULL,
            min_rating INT NOT NULL DEFAULT 0,
            icon VARCHAR(12) NOT NULL DEFAULT 'III',
            css_class VARCHAR(32) NOT NULL DEFAULT 'bronze',
            reward_coins BIGINT NOT NULL DEFAULT 0,
            reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
            reward_xp INT UNSIGNED NOT NULL DEFAULT 0,
            sort_order INT NOT NULL DEFAULT 0,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_league_key (league_key),
            KEY idx_league_rating (is_active,min_rating,sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS user_league_rewards (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            league_key VARCHAR(32) NOT NULL,
            reward_coins BIGINT NOT NULL DEFAULT 0,
            reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
            reward_xp INT UNSIGNED NOT NULL DEFAULT 0,
            received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_user_league_reward (user_id,league_key),
            KEY idx_user_league_received (user_id,received_at),
            CONSTRAINT fk_user_league_reward_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS notifications (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            type VARCHAR(40) NOT NULL DEFAULT 'system',
            title VARCHAR(120) NOT NULL,
            message VARCHAR(255) NOT NULL DEFAULT '',
            link_url VARCHAR(255) NOT NULL DEFAULT '',
            is_read TINYINT(1) NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_notifications_user (user_id,is_read,id),
            CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $leagueDefaults = default_league_definitions();
    $leagueInsert = $pdo->prepare(
        'INSERT INTO league_definitions (league_key,name,short_name,min_rating,icon,css_class,reward_coins,reward_dice,reward_xp,sort_order,is_active)
         VALUES (?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE league_key=league_key'
    );
    foreach ($leagueDefaults as $leagueRow) {
        $leagueInsert->execute([
            $leagueRow['league_key'],$leagueRow['name'],$leagueRow['short_name'],$leagueRow['min_rating'],$leagueRow['icon'],$leagueRow['css_class'],
            $leagueRow['reward_coins'],$leagueRow['reward_dice'],$leagueRow['reward_xp'],$leagueRow['sort_order'],$leagueRow['is_active']
        ]);
    }

    $routeStmt = $pdo->prepare('SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1');
    $routeStmt->execute(['admin_route_slug']);
    $adminRoute = strtolower(trim((string)$routeStmt->fetchColumn()));
    if (!preg_match('/^[a-z0-9][a-z0-9-]{11,63}$/', $adminRoute) || $adminRoute === 'command-center') {
        try { $adminRoute = 'vault-' . bin2hex(random_bytes(8)); }
        catch (Throwable $ignored) { $adminRoute = 'vault-' . substr(hash('sha256', uniqid('', true)), 0, 16); }
        $settingStmt->execute(['admin_route_slug', $adminRoute]);
    }


    // Poker Wars 0.7.0: expanded payments, gifts, chat moderation, editable header and daily missions.
    if (!database_column_exists($pdo, 'users', 'chat_muted_until')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN chat_muted_until DATETIME NULL AFTER is_banned");
    }
    if (!database_column_exists($pdo, 'users', 'chat_warning_count')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN chat_warning_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER chat_muted_until");
    }

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS daily_tasks (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            task_key VARCHAR(40) NOT NULL,
            task_type VARCHAR(40) NOT NULL DEFAULT 'play_games',
            title VARCHAR(100) NOT NULL,
            description VARCHAR(255) NOT NULL DEFAULT '',
            target_value INT UNSIGNED NOT NULL DEFAULT 1,
            reward_coins BIGINT NOT NULL DEFAULT 0,
            reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
            icon VARCHAR(32) NOT NULL DEFAULT 'dice',
            sort_order INT NOT NULL DEFAULT 0,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_daily_task_key (task_key),
            KEY idx_daily_tasks_active (is_active,sort_order,id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS coin_packages (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(80) NOT NULL,
            coins_amount BIGINT NOT NULL DEFAULT 0,
            price_dice INT UNSIGNED NOT NULL DEFAULT 0,
            bonus_percent INT UNSIGNED NOT NULL DEFAULT 0,
            badge VARCHAR(40) NOT NULL DEFAULT '',
            sort_order INT NOT NULL DEFAULT 0,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_coin_packages_active (is_active,sort_order,id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS friend_gift_catalog (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(80) NOT NULL,
            description VARCHAR(180) NOT NULL DEFAULT '',
            icon VARCHAR(32) NOT NULL DEFAULT 'gift',
            price_dice INT UNSIGNED NOT NULL DEFAULT 0,
            reward_coins BIGINT NOT NULL DEFAULT 0,
            reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
            rarity VARCHAR(24) NOT NULL DEFAULT 'rare',
            sort_order INT NOT NULL DEFAULT 0,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_friend_gift_catalog (is_active,sort_order,id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS friend_gifts (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            catalog_id INT UNSIGNED NOT NULL,
            sender_id BIGINT UNSIGNED NOT NULL,
            receiver_id BIGINT UNSIGNED NOT NULL,
            gift_title VARCHAR(80) NOT NULL,
            price_dice INT UNSIGNED NOT NULL DEFAULT 0,
            reward_coins BIGINT NOT NULL DEFAULT 0,
            reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
            message VARCHAR(180) NOT NULL DEFAULT '',
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_friend_gifts_sender_day (sender_id,created_at),
            KEY idx_friend_gifts_receiver (receiver_id,created_at),
            CONSTRAINT fk_friend_gift_catalog FOREIGN KEY (catalog_id) REFERENCES friend_gift_catalog(id) ON DELETE RESTRICT,
            CONSTRAINT fk_friend_gift_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_friend_gift_receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS chat_moderation_logs (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL,
            admin_id BIGINT UNSIGNED NOT NULL,
            action_type ENUM('warning','mute','unmute') NOT NULL,
            message VARCHAR(255) NOT NULL DEFAULT '',
            expires_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_chat_mod_user (user_id,action_type,expires_at,id),
            CONSTRAINT fk_chat_mod_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_chat_mod_admin FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE RESTRICT
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $dailyDefaults = [
        ['play_games','play_games','Сыграть 2 партии','Завершите две партии за любыми столами.',2,500,0,'dice',10],
        ['win_game','win_games','Победить 1 раз','Одержите хотя бы одну победу сегодня.',1,800,0,'trophy',20],
        ['social','chat_messages','Написать 5 сообщений','Общайтесь в лобби или за игровым столом.',5,250,2,'chat',30],
        ['friendly_gift','send_gifts','Отправить подарок другу','Порадуйте одного игрока из списка друзей.',1,350,1,'gift',40],
    ];
    $dailyInsert = $pdo->prepare('INSERT INTO daily_tasks (task_key,task_type,title,description,target_value,reward_coins,reward_dice,icon,sort_order) VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE task_key=task_key');
    foreach ($dailyDefaults as $row) $dailyInsert->execute($row);

    if ((int)$pdo->query('SELECT COUNT(*) FROM coin_packages')->fetchColumn() === 0) {
        $pdo->exec("INSERT INTO coin_packages (title,coins_amount,price_dice,bonus_percent,badge,sort_order) VALUES
            ('Кошель фишек',15000,120,0,'ВЫГОДНО',10),
            ('Банк игрока',50000,320,10,'POPULAR',20),
            ('Казна чемпиона',140000,760,20,'MAX',30)");
    }
    if ((int)$pdo->query('SELECT COUNT(*) FROM friend_gift_catalog')->fetchColumn() === 0) {
        $pdo->exec("INSERT INTO friend_gift_catalog (title,description,icon,price_dice,reward_coins,reward_dice,rarity,sort_order) VALUES
            ('Фишка удачи','Небольшой знак внимания с монетами для друга.','gift',15,500,0,'rare',10),
            ('Золотые кости','Премиальный подарок с игровыми монетами.','dice',45,2500,0,'epic',20),
            ('Корона победителя','Редкий клубный подарок: монеты и несколько костей.','trophy',120,7500,5,'legendary',30)");
    }

    $v7Settings = [
        'payment_yoomoney_enabled'=>'0','payment_yoomoney_wallet'=>'','payment_yoomoney_secret'=>'',
        'payment_cards_enabled'=>'0','payment_sbp_enabled'=>'0',
        'payment_lava_enabled'=>'0','payment_lava_shop_id'=>'','payment_lava_secret_key'=>'','payment_lava_webhook_key'=>'',
        'payment_robokassa_enabled'=>'0','payment_robokassa_login'=>'','payment_robokassa_password1'=>'','payment_robokassa_password2'=>'','payment_robokassa_hash'=>'MD5','payment_robokassa_test'=>'1',
        'header_brand_title'=>'Poker Wars','header_brand_subtitle'=>'PRIVATE DICE CLUB','header_announcement'=>'','header_announcement_url'=>'',
        'header_accent'=>'#DDBA68','header_accent_secondary'=>'#2CD9A8','header_show_wallets'=>'1','header_show_profile'=>'1',
        'friend_gift_daily_limit'=>'10'
    ];
    foreach ($v7Settings as $key=>$value) $settingStmt->execute([$key,$value]);


    // Poker Wars 0.8.0: seasons, tournament control and notification center.
    if (!database_column_exists($pdo, 'notifications', 'event_key')) {
        $pdo->exec("ALTER TABLE notifications ADD COLUMN event_key VARCHAR(120) NULL AFTER link_url");
    }
    if (!database_index_exists($pdo, 'notifications', 'uq_notification_event')) {
        $pdo->exec("ALTER TABLE notifications ADD UNIQUE KEY uq_notification_event (user_id,event_key)");
    }

    $tournamentColumns = [
        'registration_opens_at' => "ALTER TABLE tournaments ADD COLUMN registration_opens_at DATETIME NULL AFTER description",
        'ends_at' => "ALTER TABLE tournaments ADD COLUMN ends_at DATETIME NULL AFTER starts_at",
        'notify_before_minutes' => "ALTER TABLE tournaments ADD COLUMN notify_before_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60 AFTER ends_at",
        'reward_dice' => "ALTER TABLE tournaments ADD COLUMN reward_dice INT UNSIGNED NOT NULL DEFAULT 0 AFTER prize_coins",
        'accent_color' => "ALTER TABLE tournaments ADD COLUMN accent_color CHAR(7) NOT NULL DEFAULT '#DDBA68' AFTER reward_dice",
        'is_featured' => "ALTER TABLE tournaments ADD COLUMN is_featured TINYINT(1) NOT NULL DEFAULT 1 AFTER accent_color",
    ];
    foreach ($tournamentColumns as $column => $sql) {
        if (!database_column_exists($pdo, 'tournaments', $column)) $pdo->exec($sql);
    }

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS seasons (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(100) NOT NULL,
            starts_at DATETIME NOT NULL,
            ends_at DATETIME NOT NULL,
            status ENUM('scheduled','active','finished') NOT NULL DEFAULT 'scheduled',
            reset_rating INT NOT NULL DEFAULT 0,
            finished_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_seasons_status_dates (status,starts_at,ends_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS season_results (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            season_id INT UNSIGNED NOT NULL,
            user_id BIGINT UNSIGNED NOT NULL,
            final_rating INT NOT NULL DEFAULT 0,
            final_rank INT UNSIGNED NOT NULL DEFAULT 0,
            wins INT UNSIGNED NOT NULL DEFAULT 0,
            losses INT UNSIGNED NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_season_result (season_id,user_id),
            KEY idx_season_result_rank (season_id,final_rank),
            CONSTRAINT fk_season_result_season FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
            CONSTRAINT fk_season_result_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    if (!database_column_exists($pdo, 'user_league_rewards', 'season_id')) {
        $pdo->exec("ALTER TABLE user_league_rewards ADD COLUMN season_id INT UNSIGNED NOT NULL DEFAULT 0 AFTER league_key");
    }
    if (database_index_exists($pdo, 'user_league_rewards', 'uq_user_league_reward')) {
        $pdo->exec("ALTER TABLE user_league_rewards DROP INDEX uq_user_league_reward");
    }
    if (!database_index_exists($pdo, 'user_league_rewards', 'uq_user_league_reward_season')) {
        $pdo->exec("ALTER TABLE user_league_rewards ADD UNIQUE KEY uq_user_league_reward_season (user_id,league_key,season_id)");
    }

    $v8Settings = [
        'season_enabled'=>'0',
        'season_duration_months'=>'3',
        'season_reset_rating'=>'0',
        'season_name_pattern'=>'Сезон {n}',
        'season_next_reset_at'=>'',
        'season_current_id'=>'0',
        'tournament_default_notify_minutes'=>'60',
        'notification_center_enabled'=>'1',
    ];
    foreach ($v8Settings as $key=>$value) $settingStmt->execute([$key,$value]);



    // Poker Wars 0.9.0: secure ZIP modules and plugins.
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS extensions (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            extension_type ENUM('module','plugin') NOT NULL,
            slug VARCHAR(64) NOT NULL,
            name VARCHAR(120) NOT NULL,
            version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
            description VARCHAR(500) NOT NULL DEFAULT '',
            author VARCHAR(120) NOT NULL DEFAULT '',
            directory_name VARCHAR(64) NOT NULL,
            entry_file VARCHAR(190) NOT NULL DEFAULT 'bootstrap.php',
            manifest_json MEDIUMTEXT NOT NULL,
            is_enabled TINYINT(1) NOT NULL DEFAULT 0,
            installed_by BIGINT UNSIGNED NULL,
            last_error VARCHAR(500) NULL,
            installed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_extensions_type_slug (extension_type,slug),
            KEY idx_extensions_enabled (is_enabled,extension_type,name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $v9Settings = [
        'extension_upload_max_mb'=>'20',
        'premium_interface_version'=>'imperial-v9'
    ];
    foreach ($v9Settings as $key=>$value) $settingStmt->execute([$key,$value]);

    // Poker Wars 1.0.0: player action menu, private chat access, blacklist and expanded moderation.
    if (!database_column_exists($pdo, 'users', 'ban_reason')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN ban_reason VARCHAR(255) NOT NULL DEFAULT '' AFTER is_banned");
    }
    if (!database_column_exists($pdo, 'users', 'banned_at')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN banned_at DATETIME NULL AFTER ban_reason");
    }
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS user_blocks (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            blocker_id BIGINT UNSIGNED NOT NULL,
            blocked_id BIGINT UNSIGNED NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_user_block_pair (blocker_id, blocked_id),
            KEY idx_user_blocks_blocked (blocked_id, blocker_id),
            CONSTRAINT fk_user_blocks_blocker FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
            CONSTRAINT fk_user_blocks_blocked FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS moderation_actions (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            admin_id BIGINT UNSIGNED NOT NULL,
            target_user_id BIGINT UNSIGNED NOT NULL,
            action_type ENUM('warning','mute','ban','unban') NOT NULL,
            reason VARCHAR(255) NOT NULL DEFAULT '',
            expires_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_moderation_target (target_user_id, created_at),
            CONSTRAINT fk_moderation_admin FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE RESTRICT,
            CONSTRAINT fk_moderation_target FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $v10Settings = [
        'premium_interface_version'=>'obsidian-2026',
        'chat_player_menu_enabled'=>'1',
        'private_messages_friends_only'=>'0'
    ];
    foreach ($v10Settings as $key=>$value) $settingStmt->execute([$key,$value]);

    apply_stage3_migration($pdo);
    apply_stage4_migration($pdo);
    apply_stage153_migration($pdo);
    apply_stage157_migration($pdo);
    apply_stage1513_migration($pdo);
    apply_stage1520_migration($pdo);
    apply_stage1521_migration($pdo);
    apply_stage1525_migration($pdo);
    apply_stage1526_migration($pdo);
    $version = $pdo->prepare('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
    $version->execute(['schema_version','1.5.26']);
}
