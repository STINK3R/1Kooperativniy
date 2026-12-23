<?php
declare(strict_types=1);

/**
 * Гифки, загруженные из админки: лежат в storage/gifs, снаружи папка закрыта.
 * Без сессии и базы. Имя файла — хеш содержимого, поэтому кеш вечный.
 */
$name = (string)($_GET['f'] ?? '');
$file = __DIR__ . '/storage/gifs/' . $name;
if (!preg_match('/^[a-f0-9]{32}\.gif$/', $name) || !is_file($file)) {
    http_response_code(404);
    exit;
}
$etag = '"' . substr($name, 0, 32) . '"';
header('Content-Type: image/gif');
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
