SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username VARCHAR(24) NOT NULL,
    email VARCHAR(190) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    coins BIGINT NOT NULL DEFAULT 5000,
    dice_currency BIGINT NOT NULL DEFAULT 25,
    level INT UNSIGNED NOT NULL DEFAULT 1,
    xp INT UNSIGNED NOT NULL DEFAULT 0,
    wins INT UNSIGNED NOT NULL DEFAULT 0,
    losses INT UNSIGNED NOT NULL DEFAULT 0,
    rating INT NOT NULL DEFAULT 0,
    avatar VARCHAR(120) NOT NULL DEFAULT 'default.webp',
    bio VARCHAR(255) NOT NULL DEFAULT '',
    nickname_color CHAR(7) NOT NULL DEFAULT '#F7F4EA',
    nickname_color_secondary CHAR(7) NOT NULL DEFAULT '#F7F4EA',
    nickname_color_tertiary CHAR(7) NOT NULL DEFAULT '#F7F4EA',
    nickname_effect VARCHAR(24) NOT NULL DEFAULT 'solid',
    nickname_style_id INT UNSIGNED NULL,
    active_dice_skin_id INT UNSIGNED NULL,
    is_bot TINYINT(1) NOT NULL DEFAULT 0,
    tutorial_seen TINYINT(1) NOT NULL DEFAULT 1,
    is_admin TINYINT(1) NOT NULL DEFAULT 0,
    is_banned TINYINT(1) NOT NULL DEFAULT 0,
    ban_reason VARCHAR(255) NOT NULL DEFAULT '',
    banned_at DATETIME NULL,
    chat_muted_until DATETIME NULL,
    chat_warning_count INT UNSIGNED NOT NULL DEFAULT 0,
    last_seen DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_username (username),
    UNIQUE KEY uq_users_email (email),
    KEY idx_users_rating (rating),
    KEY idx_users_last_seen (last_seen),
    KEY idx_users_bot (is_bot, is_banned, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
    setting_key VARCHAR(100) NOT NULL,
    setting_value TEXT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



CREATE TABLE IF NOT EXISTS login_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    login_key CHAR(64) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    user_id BIGINT UNSIGNED NULL,
    was_successful TINYINT(1) NOT NULL DEFAULT 0,
    user_agent VARCHAR(255) NOT NULL DEFAULT '',
    attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_login_attempts_guard (login_key, ip_address, was_successful, attempted_at),
    KEY idx_login_attempts_time (attempted_at),
    CONSTRAINT fk_login_attempt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_audit_logs (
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
    KEY idx_admin_audit_admin (admin_id, created_at),
    CONSTRAINT fk_admin_audit_user FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cron_runs (
    job_key VARCHAR(80) NOT NULL,
    last_run_at DATETIME NULL,
    last_status VARCHAR(20) NOT NULL DEFAULT 'never',
    details TEXT NULL,
    PRIMARY KEY (job_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS friendships (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    requester_id BIGINT UNSIGNED NOT NULL,
    addressee_id BIGINT UNSIGNED NOT NULL,
    status ENUM('pending','accepted','declined','blocked') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_friend_pair (requester_id, addressee_id),
    KEY idx_friend_addressee (addressee_id, status),
    CONSTRAINT fk_friend_requester FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_friend_addressee FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_rooms (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(60) NOT NULL,
    creator_id BIGINT UNSIGNED NOT NULL,
    max_players TINYINT UNSIGNED NOT NULL DEFAULT 2,
    entry_fee BIGINT NOT NULL DEFAULT 100,
    total_rounds TINYINT UNSIGNED NOT NULL DEFAULT 12,
    ruleset VARCHAR(24) NOT NULL DEFAULT 'classic_short',
    status ENUM('waiting','playing','finished','cancelled') NOT NULL DEFAULT 'waiting',
    current_round TINYINT UNSIGNED NOT NULL DEFAULT 1,
    current_player_id BIGINT UNSIGNED NULL,
    celebration_until DATETIME NULL,
    winner_id BIGINT UNSIGNED NULL,
    started_at DATETIME NULL,
    finished_at DATETIME NULL,
    finish_reason VARCHAR(30) NOT NULL DEFAULT 'normal',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_rooms_status (status, created_at),
    KEY idx_rooms_creator (creator_id),
    CONSTRAINT fk_rooms_creator FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_rooms_current_player FOREIGN KEY (current_player_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_rooms_winner FOREIGN KEY (winner_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS combo_gif_sets (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_combo_gif_sets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    set_id BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_combo_gif_set (user_id,set_id),
    KEY idx_user_combo_gif_sets (user_id,created_at),
    CONSTRAINT fk_user_combo_gif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_combo_gif_set FOREIGN KEY (set_id) REFERENCES combo_gif_sets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS combo_gif_items (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_combo_gif_selections (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS room_invitations (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_players (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    seat_no TINYINT UNSIGNED NOT NULL,
    total_score INT NOT NULL DEFAULT 0,
    school_bonus INT NOT NULL DEFAULT 0,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_room_user (room_id, user_id),
    UNIQUE KEY uq_room_seat (room_id, seat_no),
    KEY idx_gp_user (user_id, left_at),
    CONSTRAINT fk_gp_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
    CONSTRAINT fk_gp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_turns (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id BIGINT UNSIGNED NOT NULL,
    round_no TINYINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    dice_json VARCHAR(64) NOT NULL DEFAULT '[0,0,0,0,0]',
    held_json VARCHAR(64) NOT NULL DEFAULT '[false,false,false,false,false]',
    rolls_used TINYINT UNSIGNED NOT NULL DEFAULT 0,
    combination_key VARCHAR(40) NULL,
    combination_name VARCHAR(80) NULL,
    points INT NULL,
    status ENUM('active','scored') NOT NULL DEFAULT 'active',
    deadline_at DATETIME NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_turn (room_id, round_no, user_id),
    KEY idx_turn_user (user_id, status),
    CONSTRAINT fk_turn_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
    CONSTRAINT fk_turn_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_round_scores (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id BIGINT UNSIGNED NOT NULL,
    round_no TINYINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    combination_key VARCHAR(40) NOT NULL,
    combination_name VARCHAR(80) NOT NULL,
    points INT NOT NULL,
    dice_json VARCHAR(64) NOT NULL,
    rolls_used TINYINT UNSIGNED NOT NULL DEFAULT 0,
    stage_key VARCHAR(16) NOT NULL DEFAULT 'legacy',
    result_mode ENUM('positive','negative') NOT NULL DEFAULT 'positive',
    auto_scored TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_score (room_id, round_no, user_id),
    KEY idx_score_room (room_id, round_no),
    CONSTRAINT fk_score_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
    CONSTRAINT fk_score_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_messages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    room_id BIGINT UNSIGNED NULL,
    channel ENUM('lobby','room') NOT NULL DEFAULT 'lobby',
    message VARCHAR(300) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_chat_channel (channel, room_id, id),
    CONSTRAINT fk_chat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_chat_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS private_messages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    sender_id BIGINT UNSIGNED NOT NULL,
    receiver_id BIGINT UNSIGNED NOT NULL,
    message VARCHAR(500) NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_pm_receiver (receiver_id, is_read, id),
    KEY idx_pm_pair (sender_id, receiver_id, id),
    CONSTRAINT fk_pm_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_pm_receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_blocks (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    blocker_id BIGINT UNSIGNED NOT NULL,
    blocked_id BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_block_pair (blocker_id, blocked_id),
    KEY idx_user_blocks_blocked (blocked_id, blocker_id),
    CONSTRAINT fk_user_blocks_blocker FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_blocks_blocked FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS moderation_actions (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS nickname_colors (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_nickname_colors (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    color_id INT UNSIGNED NOT NULL,
    purchased_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_nickname_color (user_id, color_id),
    KEY idx_unc_color (color_id),
    CONSTRAINT fk_unc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_unc_color FOREIGN KEY (color_id) REFERENCES nickname_colors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS dice_skins (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_dice_skins (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    skin_id INT UNSIGNED NOT NULL,
    purchased_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_dice_skin (user_id,skin_id),
    KEY idx_user_dice_skin_skin (skin_id),
    CONSTRAINT fk_user_dice_skin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_dice_skin_catalog FOREIGN KEY (skin_id) REFERENCES dice_skins(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS abandonment_events (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS abandonment_rewards (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_packages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(80) NOT NULL,
    dice_amount INT UNSIGNED NOT NULL,
    price_rub DECIMAL(10,2) NOT NULL,
    bonus_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_payment_package_title (title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_no VARCHAR(32) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    package_id BIGINT UNSIGNED NOT NULL,
    amount_rub DECIMAL(10,2) NOT NULL,
    dice_amount INT UNSIGNED NOT NULL,
    provider VARCHAR(30) NOT NULL DEFAULT 'manual',
    provider_payment_id VARCHAR(190) NULL,
    provider_payload MEDIUMTEXT NULL,
    status ENUM('new','pending','paid','cancelled','failed') NOT NULL DEFAULT 'new',
    paid_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_payment_order_no (order_no),
    KEY idx_payment_user (user_id, created_at),
    CONSTRAINT fk_payment_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_payment_package FOREIGN KEY (package_id) REFERENCES payment_packages(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS daily_task_claims (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tournaments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(100) NOT NULL,
    description VARCHAR(255) NOT NULL DEFAULT '',
    registration_opens_at DATETIME NULL,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NULL,
    notify_before_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60,
    max_players INT UNSIGNED NOT NULL DEFAULT 32,
    entry_fee BIGINT NOT NULL DEFAULT 0,
    prize_coins BIGINT NOT NULL DEFAULT 0,
    reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
    accent_color CHAR(7) NOT NULL DEFAULT '#DDBA68',
    is_featured TINYINT(1) NOT NULL DEFAULT 1,
    min_rating INT NOT NULL DEFAULT 0,
    status ENUM('scheduled','registration','running','finished','cancelled') NOT NULL DEFAULT 'registration',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_tournaments_status_start (status, starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tournament_entries (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    tournament_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_tournament_user (tournament_id, user_id),
    KEY idx_tournament_entries_user (user_id),
    CONSTRAINT fk_tournament_entry_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    CONSTRAINT fk_tournament_entry_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS league_definitions (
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
    KEY idx_league_rating (is_active, min_rating, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_league_rewards (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    league_key VARCHAR(32) NOT NULL,
    season_id INT UNSIGNED NOT NULL DEFAULT 0,
    reward_coins BIGINT NOT NULL DEFAULT 0,
    reward_dice INT UNSIGNED NOT NULL DEFAULT 0,
    reward_xp INT UNSIGNED NOT NULL DEFAULT 0,
    received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_league_reward_season (user_id, league_key, season_id),
    KEY idx_user_league_received (user_id, received_at),
    CONSTRAINT fk_user_league_reward_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    type VARCHAR(40) NOT NULL DEFAULT 'system',
    title VARCHAR(120) NOT NULL,
    message VARCHAR(255) NOT NULL DEFAULT '',
    link_url VARCHAR(255) NOT NULL DEFAULT '',
    event_key VARCHAR(120) NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_notification_event (user_id, event_key),
    KEY idx_notifications_user (user_id, is_read, id),
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS seasons (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL,
    status ENUM('scheduled','active','finished') NOT NULL DEFAULT 'scheduled',
    reset_rating INT NOT NULL DEFAULT 0,
    finished_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_seasons_status_dates (status, starts_at, ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS season_results (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    season_id INT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    final_rating INT NOT NULL DEFAULT 0,
    final_rank INT UNSIGNED NOT NULL DEFAULT 0,
    wins INT UNSIGNED NOT NULL DEFAULT 0,
    losses INT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_season_result (season_id, user_id),
    KEY idx_season_result_rank (season_id, final_rank),
    CONSTRAINT fk_season_result_season FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
    CONSTRAINT fk_season_result_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS daily_tasks (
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
    KEY idx_daily_tasks_active (is_active, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coin_packages (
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
    KEY idx_coin_packages_active (is_active, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS friend_gift_catalog (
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
    KEY idx_friend_gift_catalog (is_active, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS friend_gifts (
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
    KEY idx_friend_gifts_sender_day (sender_id, created_at),
    KEY idx_friend_gifts_receiver (receiver_id, created_at),
    CONSTRAINT fk_friend_gift_catalog FOREIGN KEY (catalog_id) REFERENCES friend_gift_catalog(id) ON DELETE RESTRICT,
    CONSTRAINT fk_friend_gift_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_friend_gift_receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_moderation_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    admin_id BIGINT UNSIGNED NOT NULL,
    action_type ENUM('warning','mute','unmute') NOT NULL,
    message VARCHAR(255) NOT NULL DEFAULT '',
    expires_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_chat_mod_user (user_id, action_type, expires_at, id),
    CONSTRAINT fk_chat_mod_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_chat_mod_admin FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


INSERT INTO league_definitions (league_key, name, short_name, min_rating, icon, css_class, reward_coins, reward_dice, reward_xp, sort_order, is_active) VALUES
('bronze','Бронзовая лига','Бронза',0,'III','bronze',0,0,0,10,1),
('silver','Серебряная лига','Серебро',300,'II','silver',2500,10,120,20,1),
('gold','Золотая лига','Золото',700,'I','gold',6500,25,240,30,1),
('elite','Элитная лига','Элита',1200,'◆','elite',15000,60,500,40,1),
('legend','Легендарная лига','Легенда',2000,'♛','legend',35000,150,1000,50,1)
ON DUPLICATE KEY UPDATE league_key = VALUES(league_key);



CREATE TABLE IF NOT EXISTS extensions (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO settings (setting_key, setting_value) VALUES
('site_name', 'Poker Wars'),
('registration_enabled', '1'),
('lobby_chat_enabled', '1'),
('payment_provider', 'disabled'),
('payment_yookassa_enabled', '0'),
('payment_yookassa_shop_id', ''),
('payment_yookassa_secret_key', ''),
('payment_yookassa_receipt_enabled', '0'),
('payment_yookassa_accept_test', '0'),
('payment_yookassa_vat_code', '1'),
('payment_webmoney_enabled', '0'),
('payment_webmoney_purse', ''),
('payment_webmoney_secret_key', ''),
('payment_webmoney_signature_method', 'SHA256'),
('payment_webmoney_accept_test', '0'),
('payment_shop_text', 'Платёжный модуль ещё не настроен администратором.'),
('leave_penalty_percent', '50'),
('abandon_reward_first', '50'),
('abandon_reward_second', '30'),
('abandon_reward_third', '10'),
('abandon_reward_daily_limit', '3'),
('admin_route_slug', 'command-center'),
('payment_yoomoney_enabled', '0'),
('payment_yoomoney_wallet', ''),
('payment_yoomoney_secret', ''),
('payment_cards_enabled', '0'),
('payment_sbp_enabled', '0'),
('payment_lava_enabled', '0'),
('payment_lava_shop_id', ''),
('payment_lava_secret_key', ''),
('payment_lava_webhook_key', ''),
('payment_robokassa_enabled', '0'),
('payment_robokassa_login', ''),
('payment_robokassa_password1', ''),
('payment_robokassa_password2', ''),
('payment_robokassa_hash', 'MD5'),
('payment_robokassa_test', '1'),
('header_brand_title', 'Poker Wars'),
('header_brand_subtitle', 'PRIVATE DICE CLUB'),
('header_announcement', ''),
('header_announcement_url', ''),
('header_accent', '#DDBA68'),
('header_accent_secondary', '#2CD9A8'),
('header_show_wallets', '1'),
('header_show_profile', '1'),
('friend_gift_daily_limit', '10'),
('season_enabled', '0'),
('season_duration_months', '3'),
('season_reset_rating', '0'),
('season_name_pattern', 'Сезон {n}'),
('season_next_reset_at', ''),
('season_current_id', '0'),
('tournament_default_notify_minutes', '60'),
('notification_center_enabled', '1'),
('extension_upload_max_mb', '20'),
('premium_interface_version', 'obsidian-2026'),
('chat_player_menu_enabled', '1'),
('private_messages_friends_only', '0'),
('maintenance_mode', '0'),
('maintenance_message', 'Poker Wars временно закрыта на техническое обслуживание.'),
('force_https', '0'),
('admin_ip_allowlist', ''),
('session_idle_minutes', '180'),
('session_rotate_minutes', '30'),
('login_max_attempts', '5'),
('login_lock_minutes', '30'),
('cron_token', ''),
('game_turn_seconds', '60'),
('table_music_enabled', '1'),
('table_music_volume', '22'),
('room_invite_expire_minutes', '30'),
('bot_tables_enabled', '1'),
('bot_tables_target', '5'),
('bot_think_seconds', '3'),
('schema_version', '1.5.20')
ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);


INSERT INTO nickname_colors (name, description, badge, hex_color, secondary_color, tertiary_color, effect, price_dice, rarity, sort_order) VALUES
('Классический', 'Чистый светлый ник без анимации.', 'БАЗОВЫЙ', '#F7F4EA', '#F7F4EA', '#F7F4EA', 'solid', 0, 'common', 10),
('Имперское золото', 'Мягкое движение настоящего золотого блика.', 'PREMIUM', '#FFF1A8', '#D99A2B', '#FFF8D1', 'gold', 250, 'rare', 20),
('Красный неон', 'Яркий неоновый контур с живым пульсом.', 'NEON', '#FF496C', '#FFB0C0', '#8A102A', 'neon', 350, 'rare', 30),
('Лазурный неон', 'Холодное сияние ночного мегаполиса.', 'NEON', '#45E8FF', '#B9F8FF', '#1660FF', 'neon', 390, 'rare', 40),
('Изумрудный поток', 'Переливающийся зелёный градиент.', 'FLOW', '#44F0A7', '#C9FF72', '#13A86B', 'emerald', 450, 'rare', 50),
('Северное сияние', 'Плавные волны зелёного, синего и фиолетового.', 'AURORA', '#63FFD5', '#5D8CFF', '#D66BFF', 'aurora', 550, 'epic', 60),
('Ледяная корона', 'Мерцающий морозный свет и ледяная кромка.', 'FROST', '#E8FDFF', '#62DFFF', '#7E9BFF', 'ice', 650, 'epic', 70),
('Живое пламя', 'Ник будто горит настоящим огнём.', 'FIRE', '#FFF19B', '#FF7A24', '#FF234F', 'fire', 750, 'epic', 80),
('Галактика', 'Глубокий космический перелив с сиянием звёзд.', 'SPACE', '#77D7FF', '#A970FF', '#FF5DA2', 'galaxy', 900, 'epic', 90),
('Токсичный импульс', 'Кислотное свечение с резким энергетическим ритмом.', 'TOXIC', '#D9FF40', '#3BFF94', '#17B8A0', 'toxic', 1050, 'epic', 100),
('Голограмма', 'Хроматический перелив цифровой голограммы.', 'HOLO', '#7CF7FF', '#FF83E7', '#FFE582', 'hologram', 1200, 'legendary', 110),
('Королевский пурпур', 'Благородный пурпур с золотым отблеском.', 'ROYAL', '#F1B2FF', '#8B4DFF', '#FFD477', 'royal', 1350, 'legendary', 120),
('Плазменный разряд', 'Быстрое движение горячей плазмы.', 'PLASMA', '#B8F4FF', '#4B7BFF', '#FF45E6', 'plasma', 1500, 'legendary', 130),
('Радужный джекпот', 'Непрерывный радужный перелив.', 'JACKPOT', '#FF5F6D', '#FFD56B', '#6BFFEA', 'rainbow', 1700, 'legendary', 140),
('Кибер-сигнал', 'Цифровое мерцание голубого и малинового.', 'CYBER', '#50F6FF', '#FF4FD8', '#7A5CFF', 'cyber', 1900, 'legendary', 150),
('Кровавая луна', 'Тёмно-красный живой отблеск.', 'BLOOD', '#FF8795', '#C51038', '#52000D', 'blood', 2100, 'legendary', 160),
('Электрический шторм', 'Молниеносное синее сияние.', 'VOLT', '#F2FFFF', '#48C8FF', '#5A55FF', 'electric', 2350, 'legendary', 170),
('Хрустальный свет', 'Чистый блеск огранённого кристалла.', 'CRYSTAL', '#FFFFFF', '#8BE9FF', '#D7A5FF', 'crystal', 2600, 'legendary', 180),
('Небесный престол', 'Свет звёзд и сияние высшей лиги.', 'CELESTIAL', '#FFF5BE', '#91D7FF', '#C09BFF', 'celestial', 2900, 'mythic', 190),
('Призма удачи', 'Быстрые спектральные блики на каждой букве.', 'PRISM', '#FF8BCB', '#73F4FF', '#FFF084', 'prism', 3250, 'mythic', 200),
('Сердце магмы', 'Расплавленный металл и огненные жилы.', 'MAGMA', '#FFF2A0', '#FF6928', '#9D0B00', 'magma', 3650, 'mythic', 210),
('Лёд и пламя', 'Контрастный перелив холода и жара.', 'DUAL', '#70E9FF', '#FFFFFF', '#FF4B2B', 'frostfire', 4100, 'mythic', 220),
('Бездна', 'Тёмная энергия с редкими фиолетовыми вспышками.', 'VOID', '#B996FF', '#4B1B8F', '#090014', 'void', 4600, 'mythic', 230),
('Абсолютная тень', 'Чёрный хром с серебряным краем.', 'EXCLUSIVE', '#F0F2F8', '#4D5363', '#050608', 'shadow', 5200, 'mythic', 240);


INSERT INTO dice_skins (slug,name,description,badge,face_color,pip_color,edge_color,glow_color,material,price_dice,rarity,sort_order) VALUES
('classic-ivory','Классическая слоновая кость','Сдержанный клубный набор с тёплой фактурой.','БАЗОВЫЙ','#F3E9D4','#17130E','#C8A566','#DDBA68','classic',0,'common',10),
('emerald-club','Изумрудный клуб','Глубокий зелёный камень с золотыми точками.','RARE','#0E4A38','#F8D98A','#C59A45','#39E2A5','emerald',280,'rare',20),
('imperial-gold','Имперское золото','Тяжёлые золотые кости для игроков высшей лиги.','PREMIUM','#D7A33E','#2B1805','#FFE39A','#F7C657','gold',520,'epic',30),
('black-obsidian','Чёрный обсидиан','Чёрный камень с холодным серебряным блеском.','EPIC','#101216','#E9EDF5','#5D6573','#A7B9D8','obsidian',690,'epic',40),
('royal-ruby','Королевский рубин','Рубиновая огранка и живой красный отблеск.','ROYAL','#7E1128','#FFF0CF','#D55A6C','#FF4B6E','ruby',880,'epic',50),
('amethyst-night','Аметистовая ночь','Фиолетовый кристалл с мягким мистическим свечением.','LIMITED','#401B63','#F7E6FF','#A970D0','#B77BFF','amethyst',1100,'legendary',60),
('sapphire-storm','Сапфировый шторм','Холодный синий металл и электрический контур.','VOLT','#123D72','#EEF9FF','#5FA4E8','#46C8FF','sapphire',1380,'legendary',70),
('frost-crown','Ледяная корона','Морозное стекло и свет северного сияния.','FROST','#DDF8FF','#16405A','#8AD7EB','#A8F5FF','frost',1650,'legendary',80),
('magma-core','Сердце магмы','Тёмная вулканическая поверхность с огненными жилами.','MYTHIC','#2A1510','#FFE7A3','#A33E1C','#FF6B2C','magma',2250,'mythic',90),
('galaxy-void','Галактическая бездна','Космический градиент и редкие звёздные вспышки.','EXCLUSIVE','#21123E','#F4EFFF','#6951A8','#B36CFF','galaxy',2900,'mythic',100)
ON DUPLICATE KEY UPDATE name=VALUES(name),description=VALUES(description),badge=VALUES(badge),face_color=VALUES(face_color),pip_color=VALUES(pip_color),edge_color=VALUES(edge_color),glow_color=VALUES(glow_color),material=VALUES(material),price_dice=VALUES(price_dice),rarity=VALUES(rarity),sort_order=VALUES(sort_order);

INSERT IGNORE INTO user_dice_skins (user_id,skin_id)
SELECT u.id,ds.id FROM users u JOIN dice_skins ds ON ds.slug='classic-ivory';

UPDATE users u JOIN dice_skins ds ON ds.slug='classic-ivory' SET u.active_dice_skin_id=ds.id WHERE u.active_dice_skin_id IS NULL;

INSERT IGNORE INTO user_nickname_colors (user_id,color_id)
SELECT u.id,nc.id FROM users u JOIN (SELECT id FROM nickname_colors WHERE price_dice=0 ORDER BY sort_order,id LIMIT 1) nc;

UPDATE users u JOIN (SELECT id,hex_color,secondary_color,tertiary_color,effect FROM nickname_colors WHERE price_dice=0 ORDER BY sort_order,id LIMIT 1) nc
SET u.nickname_color=nc.hex_color,u.nickname_color_secondary=nc.secondary_color,u.nickname_color_tertiary=nc.tertiary_color,u.nickname_effect=nc.effect,u.nickname_style_id=nc.id
WHERE u.nickname_style_id IS NULL;

INSERT INTO payment_packages (title, dice_amount, price_rub, bonus_percent, sort_order) VALUES
('Стартовый набор', 100, 99.00, 0, 10),
('Удачный бросок', 550, 499.00, 10, 20),
('Королевский набор', 1200, 999.00, 20, 30)
ON DUPLICATE KEY UPDATE dice_amount=VALUES(dice_amount), price_rub=VALUES(price_rub), bonus_percent=VALUES(bonus_percent), sort_order=VALUES(sort_order);



INSERT INTO daily_tasks (task_key, task_type, title, description, target_value, reward_coins, reward_dice, icon, sort_order) VALUES
('play_games','play_games','Сыграть 2 партии','Завершите две партии за любыми столами.',2,500,0,'dice',10),
('win_game','win_games','Победить 1 раз','Одержите хотя бы одну победу сегодня.',1,800,0,'trophy',20),
('social','chat_messages','Написать 5 сообщений','Общайтесь в лобби или за игровым столом.',5,250,2,'chat',30),
('friendly_gift','send_gifts','Отправить подарок другу','Порадуйте одного игрока из списка друзей.',1,350,1,'gift',40)
ON DUPLICATE KEY UPDATE task_key=VALUES(task_key);

INSERT INTO coin_packages (title, coins_amount, price_dice, bonus_percent, badge, sort_order) VALUES
('Кошель фишек',15000,120,0,'ВЫГОДНО',10),
('Банк игрока',50000,320,10,'POPULAR',20),
('Казна чемпиона',140000,760,20,'MAX',30);

INSERT INTO friend_gift_catalog (title, description, icon, price_dice, reward_coins, reward_dice, rarity, sort_order) VALUES
('Фишка удачи','Небольшой знак внимания с монетами для друга.','gift',15,500,0,'rare',10),
('Золотые кости','Премиальный подарок с игровыми монетами.','dice',45,2500,0,'epic',20),
('Корона победителя','Редкий клубный подарок: монеты и несколько костей.','trophy',120,7500,5,'legendary',30);

INSERT INTO tournaments (title, description, starts_at, max_players, entry_fee, prize_coins, min_rating, status)
SELECT 'Кубок новичков', 'Быстрый турнир для игроков стартовой лиги.', DATE_ADD(NOW(), INTERVAL 2 DAY), 32, 250, 15000, 0, 'registration'
WHERE NOT EXISTS (SELECT 1 FROM tournaments WHERE title='Кубок новичков' AND status IN ('scheduled','registration'));


INSERT INTO tournaments (title, description, starts_at, max_players, entry_fee, prize_coins, min_rating, status)
SELECT 'Золотой бросок', 'Премиальный вечерний турнир с повышенным призовым фондом.', DATE_ADD(NOW(), INTERVAL 5 DAY), 64, 1000, 75000, 300, 'registration'
WHERE NOT EXISTS (SELECT 1 FROM tournaments WHERE title='Золотой бросок' AND status IN ('scheduled','registration'));

SET FOREIGN_KEY_CHECKS = 1;
