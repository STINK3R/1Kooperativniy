#!/bin/sh
# Хранилище игры (картинки карт, призов, бонусов, гифки) — том Docker. Он создаётся
# от root, а PHP работает под www-data: без этого шага любая загрузка из админки
# заканчивается ошибкой 422. Выполняется при каждом старте, поэтому чинит и том,
# который создали раньше.
set -e
storage=/var/www/poker/storage
if [ "$(id -u)" = 0 ] && [ -d "$storage" ]; then
    (cd "$storage" && mkdir -p cards perks prizes gifs cache && chown -R www-data:www-data .) \
        || echo "poker: storage is not writable, uploads from the admin panel will fail" >&2
fi
exec docker-php-entrypoint "$@"
