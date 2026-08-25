<?php
declare(strict_types=1);

function csrf_token(): string
{
    if (empty($_SESSION['_csrf'])) {
        $_SESSION['_csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['_csrf'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . e(csrf_token()) . '">';
}

function verify_csrf(?string $token): void
{
    $known = $_SESSION['_csrf'] ?? '';
    if (!is_string($token) || $known === '' || !hash_equals($known, $token)) {
        if (strpos((string)($_SERVER['REQUEST_URI'] ?? ''), '/api/') !== false) {
            json_response(['ok' => false, 'error' => 'Сессия устарела. Обновите страницу.'], 419);
        }
        throw new RuntimeException('Сессия устарела. Обновите страницу.');
    }
}
