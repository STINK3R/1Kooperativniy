<?php
declare(strict_types=1);

/**
 * Картинки призов турниров, загруженные из админки. Лежат в storage/prizes
 * (снаружи закрыта), отдаются отсюда. Без сессии и базы: имя файла случайное
 * и не меняется, поэтому кешировать можно навсегда.
 */
$name = (string)($_GET['f'] ?? '');
if (!preg_match('/^[a-f0-9]{20}\.(webp|png|jpg)$/', $name, $m)) {
    http_response_code(404);
    exit;
}
$file = __DIR__ . '/storage/prizes/' . $name;
if (!is_file($file)) {
    http_response_code(404);
    exit;
}
$mime = ['webp' => 'image/webp', 'png' => 'image/png', 'jpg' => 'image/jpeg'][$m[1]];
$etag = '"' . $name . '"';
header('Content-Type: ' . $mime);
header('X-Content-Type-Options: nosniff');
header('Content-Security-Policy: default-src \'none\'');
header('Cache-Control: public, max-age=31536000, immutable');
header('ETag: ' . $etag);
if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
    http_response_code(304);
    exit;
}
header('Content-Length: ' . filesize($file));
readfile($file);
