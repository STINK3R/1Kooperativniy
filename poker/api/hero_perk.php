<?php
declare(strict_types=1);

/**
 * Код с оборота карты — только её владельцу. ?card=ID → данные бонуса,
 * ?card=ID&image=1 → картинка с кодом. Ничего не кешируется: карту могут
 * выиграть, а бонус — заменить.
 */
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$pdo = db();
$cardId = (int)($_GET['card'] ?? 0);
$perk = $cardId > 0 ? hero_perk_open($pdo, (int)$user['id'], $cardId) : null;

if (!empty($_GET['image'])) {
    $file = $perk && $perk['image'] !== '' ? hero_perk_image((string)$perk['image']) : null;
    if (!$file) { http_response_code(404); exit; }
    header('Content-Type: ' . $file[0]);
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'");
    header('Cache-Control: private, no-store');
    header('Content-Length: ' . strlen($file[1]));
    echo $file[1];
    exit;
}
if (!$perk) json_response(['ok' => false, 'error' => 'Бонуса на этой карте сейчас нет.'], 404);
json_response(['ok' => true, 'perk' => hero_perk_public($perk) + [
    'description' => (string)$perk['description'],
    'code' => (string)$perk['code_text'],
    'image' => $perk['image'] !== '' ? app_url('/api/hero_perk.php?card=' . $cardId . '&image=1&v=' . (int)$perk['id'] . '-' . substr((string)$perk['image'], 0, 8)) : '',
]]);
