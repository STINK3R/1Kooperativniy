<?php
declare(strict_types=1);

/**
 * Poker Wars extension manager.
 *
 * A module archive must contain module.json; a plugin archive must contain
 * plugin.json. The manifest can be in the ZIP root or inside one top-level
 * directory. Enabled extensions are loaded from their declared entry file.
 */

function pokerwars_add_hook(string $name, callable $callback, int $priority = 10): void
{
    if (!isset($GLOBALS['pokerwars_hooks']) || !is_array($GLOBALS['pokerwars_hooks'])) {
        $GLOBALS['pokerwars_hooks'] = [];
    }
    if (!isset($GLOBALS['pokerwars_hooks'][$name])) {
        $GLOBALS['pokerwars_hooks'][$name] = [];
    }
    $GLOBALS['pokerwars_hooks'][$name][] = ['priority' => $priority, 'callback' => $callback];
}

function pokerwars_run_hook(string $name, ...$args): void
{
    $hooks = $GLOBALS['pokerwars_hooks'][$name] ?? [];
    if (!$hooks) return;
    usort($hooks, static function (array $a, array $b): int {
        return ((int)$a['priority']) <=> ((int)$b['priority']);
    });
    foreach ($hooks as $hook) {
        try {
            call_user_func_array($hook['callback'], $args);
        } catch (Throwable $exception) {
            error_log('Poker Wars hook error [' . $name . ']: ' . $exception->getMessage());
        }
    }
}

function extension_type_valid(string $type): bool
{
    return in_array($type, ['module', 'plugin'], true);
}

function extension_type_label(string $type): string
{
    return $type === 'plugin' ? 'Плагин' : 'Модуль';
}

function extension_root(string $type): string
{
    if (!extension_type_valid($type)) {
        throw new InvalidArgumentException('Неизвестный тип расширения.');
    }
    return dirname(__DIR__) . '/' . ($type === 'plugin' ? 'plugins' : 'modules');
}

function extension_manifest_name(string $type): string
{
    return $type === 'plugin' ? 'plugin.json' : 'module.json';
}

function extension_ensure_roots(): void
{
    $protection = "Options -Indexes\n<IfModule mod_authz_core.c>\n  <FilesMatch \"\\.(php|phtml|phar|json|sql|md|log)$\">\n    Require all denied\n  </FilesMatch>\n</IfModule>\n<IfModule !mod_authz_core.c>\n  <FilesMatch \"\\.(php|phtml|phar|json|sql|md|log)$\">\n    Order allow,deny\n    Deny from all\n  </FilesMatch>\n</IfModule>\n";
    foreach (['module', 'plugin'] as $type) {
        $root = extension_root($type);
        if (!is_dir($root) && !mkdir($root, 0755, true) && !is_dir($root)) {
            throw new RuntimeException('Не удалось создать каталог ' . basename($root) . '.');
        }
        if (!is_file($root . '/.htaccess')) @file_put_contents($root . '/.htaccess', $protection, LOCK_EX);
        if (!is_file($root . '/index.html')) @file_put_contents($root . '/index.html', '', LOCK_EX);
    }
}

function extension_safe_relative_path(string $path): string
{
    $path = str_replace('\\', '/', $path);
    $path = preg_replace('#/+#', '/', $path) ?? $path;
    $path = ltrim($path, '/');
    if ($path === '' || strpos($path, "\0") !== false || preg_match('#(^|/)\.\.(/|$)#', $path) || preg_match('/^[A-Za-z]:/', $path)) {
        throw new RuntimeException('ZIP содержит небезопасный путь.');
    }
    return $path;
}

function extension_remove_tree(string $path): void
{
    if (!is_dir($path)) {
        if (is_file($path) || is_link($path)) @unlink($path);
        return;
    }
    $items = scandir($path);
    if ($items === false) return;
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $child = $path . '/' . $item;
        if (is_dir($child) && !is_link($child)) extension_remove_tree($child);
        else @unlink($child);
    }
    @rmdir($path);
}

function extension_copy_tree(string $source, string $destination): void
{
    if (!is_dir($destination) && !mkdir($destination, 0755, true) && !is_dir($destination)) {
        throw new RuntimeException('Не удалось создать каталог расширения.');
    }
    $items = scandir($source);
    if ($items === false) throw new RuntimeException('Не удалось прочитать временный каталог.');
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $from = $source . '/' . $item;
        $to = $destination . '/' . $item;
        if (is_dir($from)) extension_copy_tree($from, $to);
        elseif (!copy($from, $to)) throw new RuntimeException('Не удалось скопировать файл расширения: ' . $item);
    }
}

function extension_manifest_value(array $manifest, string $key, string $default = ''): string
{
    $value = $manifest[$key] ?? $default;
    return is_scalar($value) ? trim((string)$value) : $default;
}

function extension_install_from_upload(array $upload, string $type, int $adminId): array
{
    if (!extension_type_valid($type)) throw new RuntimeException('Неизвестный тип расширения.');
    if (!class_exists('ZipArchive')) throw new RuntimeException('На сервере не включено расширение PHP ZipArchive. Включите расширение zip в панели хостинга.');
    if (($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        $code = (int)($upload['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($code === UPLOAD_ERR_INI_SIZE || $code === UPLOAD_ERR_FORM_SIZE) throw new RuntimeException('ZIP превышает разрешённый размер загрузки на сервере.');
        throw new RuntimeException('Не удалось загрузить ZIP-архив. Код ошибки: ' . $code . '.');
    }
    $name = (string)($upload['name'] ?? '');
    $size = (int)($upload['size'] ?? 0);
    $tmpFile = (string)($upload['tmp_name'] ?? '');
    if (strtolower(pathinfo($name, PATHINFO_EXTENSION)) !== 'zip') throw new RuntimeException('Разрешены только архивы ZIP.');
    $maxUploadMb = setting_int('extension_upload_max_mb', 20, 1, 100);
    if ($size < 1 || $size > $maxUploadMb * 1024 * 1024) throw new RuntimeException('Размер ZIP должен быть от 1 байта до ' . $maxUploadMb . ' МБ.');
    if (!is_uploaded_file($tmpFile) && !is_file($tmpFile)) throw new RuntimeException('Временный файл загрузки не найден.');

    extension_ensure_roots();
    $zip = new ZipArchive();
    if ($zip->open($tmpFile) !== true) throw new RuntimeException('ZIP повреждён или имеет неподдерживаемый формат.');
    if ($zip->numFiles < 1 || $zip->numFiles > 800) {
        $zip->close();
        throw new RuntimeException('Архив должен содержать от 1 до 800 файлов.');
    }

    $manifestFile = extension_manifest_name($type);
    $safeEntries = [];
    $manifestCandidates = [];
    $totalSize = 0;
    $blockedNames = ['.htaccess', '.user.ini', '.env', 'config.php', 'config.inc.php'];
    $blockedExtensions = ['phar', 'phtml', 'php3', 'php4', 'php5', 'php7', 'php8', 'cgi', 'pl', 'sh', 'exe', 'dll', 'so'];

    for ($i = 0; $i < $zip->numFiles; $i++) {
        $stat = $zip->statIndex($i);
        if (!$stat || !isset($stat['name'])) continue;
        $entryName = extension_safe_relative_path((string)$stat['name']);
        $isDirectory = substr($entryName, -1) === '/';
        $base = strtolower(basename(rtrim($entryName, '/')));
        $ext = strtolower(pathinfo($base, PATHINFO_EXTENSION));
        if (!$isDirectory && (in_array($base, $blockedNames, true) || in_array($ext, $blockedExtensions, true))) {
            $zip->close();
            throw new RuntimeException('ZIP содержит запрещённый файл: ' . $entryName . '.');
        }
        if (!$isDirectory) {
            $totalSize += (int)($stat['size'] ?? 0);
            if ($totalSize > 80 * 1024 * 1024) {
                $zip->close();
                throw new RuntimeException('Распакованный размер расширения превышает 80 МБ.');
            }
        }
        $opsys = 0; $attributes = 0;
        if ($zip->getExternalAttributesIndex($i, $opsys, $attributes)) {
            $mode = ($attributes >> 16) & 0170000;
            if ($mode === 0120000) {
                $zip->close();
                throw new RuntimeException('Символические ссылки внутри ZIP запрещены.');
            }
        }
        $safeEntries[$i] = ['name' => $entryName, 'dir' => $isDirectory];
        if (!$isDirectory && strtolower(basename($entryName)) === $manifestFile) $manifestCandidates[] = $entryName;
    }

    if (!$manifestCandidates) {
        $zip->close();
        throw new RuntimeException('В архиве не найден ' . $manifestFile . '.');
    }
    usort($manifestCandidates, static function (string $a, string $b): int {
        return substr_count($a, '/') <=> substr_count($b, '/');
    });
    $manifestPath = $manifestCandidates[0];
    $manifestRaw = $zip->getFromName($manifestPath);
    $manifest = is_string($manifestRaw) ? json_decode($manifestRaw, true) : null;
    if (!is_array($manifest) || json_last_error() !== JSON_ERROR_NONE) {
        $zip->close();
        throw new RuntimeException($manifestFile . ' содержит некорректный JSON.');
    }

    $manifestType = strtolower(extension_manifest_value($manifest, 'type', $type));
    if ($manifestType !== $type) {
        $zip->close();
        throw new RuntimeException('Тип в манифесте не совпадает с выбранным разделом.');
    }
    $slug = strtolower(extension_manifest_value($manifest, 'slug'));
    $displayName = extension_manifest_value($manifest, 'name');
    $version = extension_manifest_value($manifest, 'version', '1.0.0');
    $description = mb_substr(extension_manifest_value($manifest, 'description'), 0, 500);
    $author = mb_substr(extension_manifest_value($manifest, 'author'), 0, 120);
    $entry = extension_safe_relative_path(extension_manifest_value($manifest, 'entry', 'bootstrap.php'));
    $minPhp = extension_manifest_value($manifest, 'min_php', '7.4.0');
    $minGame = extension_manifest_value($manifest, 'min_game_version', '0.9.0');

    if (!preg_match('/^[a-z0-9][a-z0-9-]{2,63}$/', $slug)) {
        $zip->close();
        throw new RuntimeException('Поле slug: 3–64 символа, латиница, цифры и дефис.');
    }
    if ($displayName === '' || mb_strlen($displayName) > 120) {
        $zip->close();
        throw new RuntimeException('Укажите name длиной до 120 символов.');
    }
    if ($entry === $manifestFile || strtolower(pathinfo($entry, PATHINFO_EXTENSION)) !== 'php') {
        $zip->close();
        throw new RuntimeException('entry должен указывать на PHP-файл расширения.');
    }
    if ($minPhp !== '' && version_compare(PHP_VERSION, $minPhp, '<')) {
        $zip->close();
        throw new RuntimeException('Расширению требуется PHP ' . $minPhp . ' или новее.');
    }
    $gameVersion = is_file(dirname(__DIR__) . '/VERSION') ? trim((string)file_get_contents(dirname(__DIR__) . '/VERSION')) : '0.9.0';
    if ($minGame !== '' && version_compare($gameVersion, $minGame, '<')) {
        $zip->close();
        throw new RuntimeException('Расширению требуется Poker Wars ' . $minGame . ' или новее.');
    }

    $prefix = dirname($manifestPath);
    if ($prefix === '.') $prefix = '';
    $entryArchivePath = ($prefix !== '' ? $prefix . '/' : '') . $entry;
    $entryFound = false;
    foreach ($safeEntries as $info) {
        if (!$info['dir'] && $info['name'] === $entryArchivePath) { $entryFound = true; break; }
    }
    if (!$entryFound) {
        $zip->close();
        throw new RuntimeException('Файл запуска «' . $entry . '» не найден в архиве.');
    }

    $storageRoot = dirname(__DIR__) . '/storage/extension_tmp';
    if (!is_dir($storageRoot) && !mkdir($storageRoot, 0755, true) && !is_dir($storageRoot)) {
        $zip->close();
        throw new RuntimeException('Не удалось создать временный каталог установки.');
    }
    try { $token = bin2hex(random_bytes(12)); }
    catch (Throwable $ignored) { $token = sha1(uniqid('', true)); }
    $tempRoot = $storageRoot . '/' . $token;
    if (!mkdir($tempRoot, 0755, true) && !is_dir($tempRoot)) {
        $zip->close();
        throw new RuntimeException('Не удалось создать временный каталог.');
    }

    try {
        foreach ($safeEntries as $index => $info) {
            $entryName = $info['name'];
            if ($prefix !== '') {
                if (strpos($entryName, $prefix . '/') !== 0) continue;
                $relative = substr($entryName, strlen($prefix) + 1);
            } else {
                $relative = $entryName;
            }
            if ($relative === '') continue;
            $relative = extension_safe_relative_path($relative);
            $target = $tempRoot . '/' . rtrim($relative, '/');
            if ($info['dir']) {
                if (!is_dir($target) && !mkdir($target, 0755, true) && !is_dir($target)) throw new RuntimeException('Не удалось создать каталог из ZIP.');
                continue;
            }
            $parent = dirname($target);
            if (!is_dir($parent) && !mkdir($parent, 0755, true) && !is_dir($parent)) throw new RuntimeException('Не удалось создать структуру ZIP.');
            $stream = $zip->getStream($entryName);
            if (!is_resource($stream)) throw new RuntimeException('Не удалось прочитать файл из ZIP: ' . $entryName);
            $output = fopen($target, 'wb');
            if (!is_resource($output)) { fclose($stream); throw new RuntimeException('Не удалось записать файл расширения.'); }
            stream_copy_to_stream($stream, $output);
            fclose($stream); fclose($output);
            @chmod($target, 0644);
        }
    } catch (Throwable $exception) {
        $zip->close(); extension_remove_tree($tempRoot); throw $exception;
    }
    $zip->close();

    if (!is_file($tempRoot . '/' . $entry)) {
        extension_remove_tree($tempRoot);
        throw new RuntimeException('После распаковки не найден файл запуска расширения.');
    }

    $targetRoot = extension_root($type) . '/' . $slug;
    $pdo = db();
    $stmt = $pdo->prepare('SELECT * FROM extensions WHERE extension_type=? AND slug=? LIMIT 1');
    $stmt->execute([$type, $slug]);
    $existing = $stmt->fetch();
    $wasEnabled = $existing ? (int)$existing['is_enabled'] : 0;
    if (is_dir($targetRoot)) extension_remove_tree($targetRoot);
    if (!@rename($tempRoot, $targetRoot)) {
        extension_copy_tree($tempRoot, $targetRoot);
        extension_remove_tree($tempRoot);
    }
    @chmod($targetRoot, 0755);

    $manifestJson = json_encode($manifest, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($manifestJson)) $manifestJson = '{}';
    $sql = 'INSERT INTO extensions (extension_type,slug,name,version,description,author,directory_name,entry_file,manifest_json,is_enabled,installed_by,last_error,installed_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NOW(),NOW())
            ON DUPLICATE KEY UPDATE name=VALUES(name),version=VALUES(version),description=VALUES(description),author=VALUES(author),directory_name=VALUES(directory_name),entry_file=VALUES(entry_file),manifest_json=VALUES(manifest_json),installed_by=VALUES(installed_by),last_error=NULL,updated_at=NOW()';
    $pdo->prepare($sql)->execute([$type,$slug,$displayName,$version,$description,$author,$slug,$entry,$manifestJson,$wasEnabled,$adminId,null]);

    return ['name' => $displayName, 'slug' => $slug, 'version' => $version, 'updated' => (bool)$existing];
}

function extension_toggle(int $id, bool $enabled): void
{
    $pdo = db();
    $stmt = $pdo->prepare('SELECT * FROM extensions WHERE id=? LIMIT 1');
    $stmt->execute([$id]);
    $extension = $stmt->fetch();
    if (!$extension) throw new RuntimeException('Расширение не найдено.');
    $path = extension_root((string)$extension['extension_type']) . '/' . (string)$extension['directory_name'] . '/' . (string)$extension['entry_file'];
    if ($enabled && !is_file($path)) throw new RuntimeException('Файл запуска расширения не найден. Переустановите ZIP.');
    $pdo->prepare('UPDATE extensions SET is_enabled=?,last_error=NULL,updated_at=NOW() WHERE id=?')->execute([$enabled ? 1 : 0, $id]);
}

function extension_delete(int $id): array
{
    $pdo = db();
    $stmt = $pdo->prepare('SELECT * FROM extensions WHERE id=? LIMIT 1');
    $stmt->execute([$id]);
    $extension = $stmt->fetch();
    if (!$extension) throw new RuntimeException('Расширение не найдено.');
    $pdo->prepare('DELETE FROM extensions WHERE id=?')->execute([$id]);
    $directory = extension_root((string)$extension['extension_type']) . '/' . (string)$extension['directory_name'];
    extension_remove_tree($directory);
    return $extension;
}

function installed_extensions(string $type): array
{
    if (!extension_type_valid($type)) return [];
    try {
        $stmt = db()->prepare('SELECT * FROM extensions WHERE extension_type=? ORDER BY is_enabled DESC,name,id');
        $stmt->execute([$type]);
        return $stmt->fetchAll();
    } catch (Throwable $ignored) {
        return [];
    }
}

function load_enabled_extensions(): void
{
    static $loaded = false;
    if ($loaded) return;
    $loaded = true;
    extension_ensure_roots();
    try {
        $extensions = db()->query('SELECT * FROM extensions WHERE is_enabled=1 ORDER BY extension_type,id')->fetchAll();
    } catch (Throwable $ignored) {
        return;
    }
    foreach ($extensions as $extension) {
        $type = (string)$extension['extension_type'];
        if (!extension_type_valid($type)) continue;
        $base = extension_root($type) . '/' . (string)$extension['directory_name'];
        $entry = $base . '/' . extension_safe_relative_path((string)$extension['entry_file']);
        $realBase = realpath($base);
        $realEntry = realpath($entry);
        if ($realBase === false || $realEntry === false || strpos($realEntry, $realBase . DIRECTORY_SEPARATOR) !== 0 || !is_file($realEntry)) {
            try { db()->prepare('UPDATE extensions SET last_error=?,updated_at=NOW() WHERE id=?')->execute(['Файл запуска не найден.',(int)$extension['id']]); } catch (Throwable $ignored) {}
            continue;
        }
        try {
            /** @var array $extension Extension metadata is intentionally available to the entry file. */
            require_once $realEntry;
            try { db()->prepare('UPDATE extensions SET last_error=NULL WHERE id=? AND last_error IS NOT NULL')->execute([(int)$extension['id']]); } catch (Throwable $ignored) {}
        } catch (Throwable $exception) {
            error_log('Extension load failed [' . $extension['slug'] . ']: ' . $exception->getMessage());
            try { db()->prepare('UPDATE extensions SET last_error=?,updated_at=NOW() WHERE id=?')->execute([mb_substr($exception->getMessage(),0,500),(int)$extension['id']]); } catch (Throwable $ignored) {}
        }
    }
}
