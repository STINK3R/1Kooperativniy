# 1Кооперативный — Сборка и деплой

## Требования

- **Сервер**: Ubuntu 20.04+ / Debian 11+ с root доступом
- **Docker**: 24+ и Docker Compose v2
- **Домен**: DNS A-запись указывает на IP сервера
- **SSL**: Let's Encrypt (certbot)

---

## 0. Локальная разработка (Windows / macOS)

### Быстрый старт (Docker)

```bash
# 1. Клонировать репозиторий
git clone <your-repo-url>
cd 1Kooperativniy

# 2. Создать .env из примера (опционально для SMTP/Telegram)
cp .env.example .env

# 3. Запустить локально (без SSL)
docker compose -f docker-compose.local.yml up --build

# Сайт:     http://localhost
# Бэкенд:   http://localhost:5000
# Админка:   http://localhost/admin  (через nginx; напрямую :5000 только с самого сервера)
# Adminer:   http://localhost:8080 (логин: coop / coop / coop)
```

### Разработка фронтенда (без Docker)

```bash
cd frontend
npm install
npm run dev
# → http://localhost:5173 (прокси на бэкенд localhost:5000)
```

### Разработка бэкенда (без Docker)

```bash
pip install -r requirements-backend.txt
# Нужна PostgreSQL локально или через Docker:
docker compose -f docker-compose.local.yml up -d db
# Запустить бэкенд:
python server.py
```

---

## 1. Подготовка сервера (первый раз)

```bash
# Установить Docker (если не установлен)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# Установить certbot для SSL
sudo apt update && sudo apt install -y certbot

# Получить SSL-сертификат для НОВОГО домена
sudo certbot certonly --standalone -d kokonkoop.ru -d www.kokonkoop.ru
```

---

## 2. Клонирование / обновление кода

```bash
# Первый раз:
git clone <your-repo-url> /opt/1Kooperativniy
cd /opt/1Kooperativniy

# Обновление:
cd /opt/1Kooperativniy
git pull origin main
```

---

## 3. Настройка .env

Скопируйте `.env.example` → `.env` и заполните **реальными** данными:

```bash
cp .env.example .env
nano .env
```

**Обязательные переменные:**

| Переменная | Описание |
|---|---|
| `SMTP_HOST` | SMTP сервер (smtp.yandex.ru) |
| `SMTP_PORT` | Порт (587 для STARTTLS, 465 для SSL) |
| `SMTP_USER` | Email отправителя |
| `SMTP_PASS` | Пароль приложения |
| `SMTP_FROM` | Email отправителя |
| `ADMIN_NOTIFY_EMAIL` | Email для уведомлений админу |
| `TELEGRAM_BOT_TOKEN` | Токен Telegram бота |
| `TELEGRAM_ADMIN_CHAT_IDS` | Chat ID администратора |
| `SERVER_SECRET` | **Обязателен.** Подписывает токены админа и пользователей. Минимум 32 символа, иначе бэкенд не стартует: `openssl rand -hex 32` |
| `WEBSITE_URL` | **`https://refsale.ru/kokonkoop`** |
| `SITE_DOMAIN` | **`https://refsale.ru/kokonkoop`** — база для ссылок сайта |
| `CORS_ORIGINS` | `https://refsale.ru,https://www.refsale.ru`; для локальной разработки wildcard задан отдельно в `docker-compose.local.yml` |
| `VITE_DADATA_TOKEN` | Токен DaData для подсказок адресов (build-arg фронта) |

---

## 4. Миграции базы данных

> **ВАЖНО**: Миграции только **добавляют** таблицы/колонки — данные НЕ теряются.

```bash
cd /opt/1Kooperativniy

# Убедитесь что контейнер БД запущен
docker compose up -d db
sleep 5

# Применить ВСЕ миграции (безопасно повторять)
docker compose exec -T db psql -U coop -d coop < db/migrate_all.sql

# Применить V9 (промокоды, рефералы, верификация email)
docker compose exec -T db psql -U coop -d coop < db/migrate_v9.sql
```

### Отдельные миграции (если нужен контроль):

```bash
docker compose exec -T db psql -U coop -d coop < db/migrate_v3.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v4.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v5.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v6.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v7.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v8.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v9.sql
```

---

## 5. Сборка и запуск (Production с SSL)

```bash
cd /opt/1Kooperativniy

# Использовать SSL nginx конфиг
cp nginx-ssl.conf nginx.conf

# Пересобрать и запустить все контейнеры
docker compose down
docker compose up -d --build

# Проверить статус
docker compose ps
docker compose logs -f --tail=50
```

### Проверка работоспособности:

```bash
docker compose ps
curl -s http://localhost:5000/api/data | head -c 200
curl -s http://localhost | head -c 200
docker compose logs backend --tail=100
```

---

## 6. Обновление сайта (повторный деплой)

```bash
cd /opt/1Kooperativniy
git pull origin main

# Пересобрать
docker compose up -d --build backend frontend bot

# Применить новые миграции
docker compose exec -T db psql -U coop -d coop < db/migrate_v9.sql
```

> **ВАЖНО**: Volume `pgdata` и `uploads` **НЕ** удаляются при `docker compose up --build`.

---

## 7. Миграция домена: 1koop.ru / onecooperative.ru → kokonkoop.ru

> Оба старых домена должны 301-редиректить на новый. SSL-серты старых доменов остаются на сервере и продлеваются, иначе nginx не сможет выдать HTTPS-ответ и выполнить редирект.

### Шаг 1: DNS

У регистратора **kokonkoop.ru** создайте A-записи (уже сделано):

```
kokonkoop.ru      → <IP вашего сервера>
www.kokonkoop.ru  → <IP вашего сервера>
```

Проверьте распространение:

```bash
dig +short kokonkoop.ru
dig +short www.kokonkoop.ru
```

A-записи старых доменов (**1koop.ru**, **onecooperative.ru**) ОСТАВЬТЕ указывать на тот же IP — иначе редирект не сработает.

### Шаг 2: SSL-сертификат

```bash
# Остановить nginx
docker compose stop frontend

# Получить сертификат для нового домена
sudo certbot certonly --standalone -d kokonkoop.ru -d www.kokonkoop.ru

# Если www-запись ещё не пропагировалась — выпустите без www и добавьте позже:
# sudo certbot certonly --standalone -d kokonkoop.ru
# sudo certbot certonly --standalone --expand -d kokonkoop.ru -d www.kokonkoop.ru

# Запустить nginx обратно
docker compose start frontend
```

### Шаг 3: Обновить nginx-ssl.conf

Замените содержимое `nginx-ssl.conf` — измените пути к сертификатам и добавьте редирект со старого домена:

```nginx
# Редирект HTTP → HTTPS (новый + легаси)
server {
    listen 80;
    server_name kokonkoop.ru www.kokonkoop.ru 1koop.ru www.1koop.ru onecooperative.ru www.onecooperative.ru;
    return 301 https://$host$request_uri;
}

# Основной сайт
server {
    listen 443 ssl;
    server_name kokonkoop.ru www.kokonkoop.ru;

    ssl_certificate /etc/letsencrypt/live/kokonkoop.ru/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/kokonkoop.ru/privkey.pem;
    # ... остальная конфигурация без изменений ...
}

# 301 редирект со старого домена 1koop.ru
server {
    listen 443 ssl;
    server_name 1koop.ru www.1koop.ru;

    ssl_certificate /etc/letsencrypt/live/1koop.ru/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/1koop.ru/privkey.pem;

    return 301 https://kokonkoop.ru$request_uri;
}

# 301 редирект со старого домена onecooperative.ru
server {
    listen 443 ssl;
    server_name onecooperative.ru www.onecooperative.ru;

    ssl_certificate /etc/letsencrypt/live/onecooperative.ru/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/onecooperative.ru/privkey.pem;

    return 301 https://kokonkoop.ru$request_uri;
}
```

### Шаг 4: Обновить .env

```bash
WEBSITE_URL=https://refsale.ru/kokonkoop
SITE_DOMAIN=https://refsale.ru/kokonkoop
CORS_ORIGINS=https://refsale.ru,https://www.refsale.ru
```

### Шаг 5: Перезапуск

```bash
cp nginx-ssl.conf nginx.conf
docker compose up -d --build frontend backend
```

### Шаг 6: Проверка

```bash
curl -I https://kokonkoop.ru            # 200 OK
curl -I https://www.kokonkoop.ru        # 301 → https://kokonkoop.ru (или 200, если обрабатывается как основной)
curl -I https://1koop.ru                # 301 → https://kokonkoop.ru
curl -I https://www.1koop.ru            # 301 → https://kokonkoop.ru
curl -I https://onecooperative.ru       # 301 → https://kokonkoop.ru
curl -I http://kokonkoop.ru             # 301 → https://kokonkoop.ru
```

- `https://kokonkoop.ru` — основной сайт
- `https://1koop.ru`, `https://onecooperative.ru` — 301-редирект на kokonkoop.ru
- Добавить `kokonkoop.ru` в Яндекс.Вебмастер / Google Search Console (новый сайт)
- Для `1koop.ru` в Webmaster/Search Console указать **главное зеркало → kokonkoop.ru** или сделать переезд сайта

---

## 8. Бэкап базы данных

```bash
# Создать бэкап
docker compose exec db pg_dump -U coop -d coop > backup_$(date +%Y%m%d).sql

# Восстановить (ОСТОРОЖНО)
docker compose exec -T db psql -U coop -d coop < backup_YYYYMMDD.sql
```

---

## 9. Админ-панель

Доступна по HTTPS на домене:

```
https://kokonkoop.ru/admin
```

Порт 5000 слушает только loopback — снаружи бэкенд напрямую недоступен.
Раньше админка открывалась по `http://<IP>:5000/admin.html`: без TLS, без
rate-limit'ов nginx, с подделываемым `X-Real-IP`.

Чтобы пускать только со своего адреса — раскомментируйте `allow/deny`
в блоке `location = /admin` в `nginx.conf`.

Админка — React-приложение. Она проверяет текущую сессию администратора RefSale
через backend-to-backend endpoint и устанавливает краткоживущую сессию кооператива
в cookie `HttpOnly`, `Secure` (на HTTPS) и `SameSite=Strict`. Токен кооператива
недоступен JavaScript-коду браузера. Она живёт, пока открыт вход в RefSale: после выхода,
смены пароля или удаления администратора закрывается и здесь (в пределах минуты).
Изменения записываются в «Реестр действий админов» RefSale. Оба сайта обновляйте вместе:
новая админка кооператива не работает со старым RefSale. Повторно вводить пароль кооператива не нужно; если сессии RefSale нет, сначала
войдите в админку RefSale в этом же браузере, затем откройте `/kokonkoop/admin`.

Игрой управляют на отдельной странице `/poker/admin`: в админке RefSale это раздел «Покер».
Страница открыта и тогда, когда сама игра закрыта для покупателей. Старые ссылки вида
`/kokonkoop/admin?tab=poker` ведут туда же.

Старый HTML-файл не выдаётся сервером; его можно использовать только как справочник
при проверке полноты переноса функций.

**Новые функции админки:**
- Промокоды: `/api/admin/promo-codes` — создание, редактирование, удаление
- Статистика рефералов: `/api/admin/referral-stats`

---

## 10. Устранение проблем

| Проблема | Решение |
|---|---|
| 502 Bad Gateway | `docker compose restart backend` |
| Фронтенд не обновился | `docker compose up -d --build frontend` |
| БД не подключается | `docker compose logs db` → проверить healthcheck |
| Письма не приходят | Проверить SMTP_* в `.env`, `docker compose logs backend` |
| Бот не работает | `docker compose logs bot` → проверить токен |
| SSL сертификат истёк | `sudo certbot renew && docker compose restart frontend` |
| 500 на email/send-code | Миграция v9 не применена или SMTP не настроен |
| Zoom на мобильных | Viewport meta уже исправлен (max-scale=1) |

---

## Структура проекта

```
├── app/                  # Python backend (Flask)
│   ├── routes/           # API маршруты (public, admin, vip, support)
│   ├── auth.py           # HMAC-токен авторизация
│   ├── config.py         # Конфигурация из .env
│   ├── db.py             # Пул подключений PostgreSQL
│   ├── utils.py          # bcrypt хеширование, rate limiting
│   └── email_service.py  # Email уведомления (HTML шаблоны)
├── frontend/             # React + Vite + TailwindCSS v4
│   └── src/
│       ├── components/   # UI компоненты
│       ├── store/        # Zustand stores
│       ├── api/          # API клиент
│       └── types/        # TypeScript типы
├── db/                   # SQL миграции
│   ├── init.sql          # Начальная схема (новые БД)
│   ├── migrate_all.sql   # Миграции v3-v8
│   ├── migrate_v9.sql    # Промокоды, рефералы, верификация email
│   └── migrate_v*.sql    # Отдельные миграции
├── admin.html            # Админ-панель (SPA)
├── bot.py                # Telegram бот
├── server.py             # Точка входа бэкенда
├── docker-compose.yml    # Продакшн конфиг
├── docker-compose.local.yml # Локальная разработка
├── nginx-ssl.conf        # Nginx с SSL + security headers
├── Dockerfile.*          # Докерфайлы
└── .env.example          # Шаблон переменных окружения
```


---

## Вступление в кооператив и закрытые цены

- Заявка (адрес, телефон, Telegram, код пригласившего) отправляется только с отметкой «Принимаю устав».
  Текст устава, ссылка на полный документ и его версия — админка → «Система» → «Устав». У участника хранится дата и версия принятия
  (`coop_users.charter_accepted_at`, `charter_version`), они видны во вкладке «Участники».
- Цены открыты только одобренным участникам (аккаунт RefSale + заявка, одобренная админом) и гостям с кодом быстрого заказа.
  Всем остальным `/api/data` отдаёт товары с `price: null` и `prices_hidden: true` — цены вырезаются на сервере.
