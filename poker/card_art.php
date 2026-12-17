<?php
declare(strict_types=1);

/**
 * Арт карт героев, загруженный из админки. Он лежит в storage/cards, а эта
 * папка снаружи закрыта, поэтому файл отдаётся отсюда. Без сессии и базы:
 * нужен только код карты.
 */
$code = (string)($_GET['c'] ?? '');
if (!preg_match('/^[a-z0-9_]{2,48}$/', $code)) {
    http_response_code(404);
    exit;
}
foreach (['webp' => 'image/webp', 'png' => 'image/png', 'jpg' => 'image/jpeg'] as $ext => $mime) {
    $file = __DIR__ . '/storage/cards/' . $code . '.' . $ext;
    if (!is_file($file)) continue;
    $mtime = (int)filemtime($file);
    $etag = '"' . $code . '-' . $mtime . '-' . filesize($file) . '"';
    header('Content-Type: ' . $mime);
    header('X-Content-Type-Options: nosniff');
    header('Content-Security-Policy: default-src \'none\'');
    // Адрес меняется вместе с файлом (?v=время), поэтому кешировать можно надолго
    header('Cache-Control: public, max-age=31536000, immutable');
    header('ETag: ' . $etag);
    header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $mtime) . ' GMT');
    if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
        http_response_code(304);
        exit;
    }
    header('Content-Length: ' . filesize($file));
    readfile($file);
    exit;
}
http_response_code(404);
