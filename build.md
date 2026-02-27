# 1Кооперативный — Сборка и деплой на сервер

## Требования

- **Сервер**: Ubuntu 20.04+ / Debian 11+ с root доступом
- **Docker**: 24+ и Docker Compose v2
- **Домен**: DNS A-запись указывает на IP сервера
- **SSL**: Let's Encrypt (certbot)

---

## 1. Подготовка сервера (первый раз)

```bash
# Установить Docker (если не установлен)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# Установить certbot для SSL
sudo apt update && sudo apt install -y certbot

# Получить SSL-сертификат (замените домен)
sudo certbot certonly --standalone -d onecooperative.ru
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
| `SMTP_PORT` | Порт (587) |
| `SMTP_USER` | Email отправителя |
| `SMTP_PASS` | Пароль приложения |
| `SMTP_FROM` | Email отправителя |
| `ADMIN_NOTIFY_EMAIL` | Email для уведомлений админу |
| `TELEGRAM_BOT_TOKEN` | Токен Telegram бота |
| `TELEGRAM_ADMIN_CHAT_IDS` | Chat ID администратора |
| `SERVER_SECRET` | Секретный ключ (сгенерируйте: `openssl rand -hex 32`) |
| `WEBSITE_URL` | URL сайта (https://onecooperative.ru) |
| `VITE_DADATA_TOKEN` | Токен DaData для подсказок адресов |

---

## 4. Миграции базы данных (обновление с прода)

> **ВАЖНО**: У вас в проде стоит старая версия. Нужно применить миграции v3–v7.
> Данные в БД **НЕ** потеряются — миграции только **добавляют** таблицы/колонки.
> v7 не меняет схему — только документирует новый статус "ready".

### Вариант А: Применить одним скриптом (рекомендуется)

```bash
cd /opt/1Kooperativniy

# Убедитесь что контейнер БД запущен
docker compose up -d db
sleep 5

# Применить все миграции одним файлом
docker compose exec -T db psql -U coop -d coop < db/migrate_all.sql
```

### Вариант Б: Применить по одной (если хотите контроль)

```bash
docker compose exec -T db psql -U coop -d coop < db/migrate_v3.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v4.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v5.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v6.sql
docker compose exec -T db psql -U coop -d coop < db/migrate_v7.sql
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
# Все контейнеры должны быть running
docker compose ps

# Проверить бэкенд
curl -s http://localhost:5000/api/data | head -c 200

# Проверить фронтенд
curl -s http://localhost | head -c 200

# Логи (если что-то не работает)
docker compose logs backend --tail=100
docker compose logs frontend --tail=100
docker compose logs bot --tail=100
```

---

## 6. Обновление сайта (повторный деплой)

```bash
cd /opt/1Kooperativniy

# Получить новый код
git pull origin main

# Пересобрать только нужные сервисы
docker compose up -d --build backend frontend bot

# Если добавились новые миграции:
docker compose exec -T db psql -U coop -d coop < db/migrate_all.sql
```

> **ВАЖНО**: Volume `pgdata` и `uploads` **НЕ** удаляются при `docker compose up --build`.
> Данные БД и загруженные файлы сохраняются.

---

## 7. Бэкап базы данных

```bash
# Создать бэкап
docker compose exec db pg_dump -U coop -d coop > backup_$(date +%Y%m%d).sql

# Восстановить из бэкапа (ОСТОРОЖНО — перезапишет данные)
docker compose exec -T db psql -U coop -d coop < backup_YYYYMMDD.sql
```

---

## 8. Админ-панель

Админ-панель доступна **только** через прямой IP бэкенда (заблокирована на домене):

```
http://<IP-сервера>:5000/admin.html
```

Логин по умолчанию: `admin` / пароль из настроек (меняется в админке).

---

## 9. Устранение проблем

| Проблема | Решение |
|---|---|
| 502 Bad Gateway | `docker compose restart backend` |
| Фронтенд не обновился | `docker compose up -d --build frontend` |
| БД не подключается | `docker compose logs db` → проверить healthcheck |
| Письма не приходят | Проверить SMTP_* в `.env`, `docker compose logs backend` |
| Бот не работает | `docker compose logs bot` → проверить токен |
| SSL сертификат истёк | `sudo certbot renew && docker compose restart frontend` |

---

## Структура проекта

```
├── app/                  # Python backend (Flask)
│   ├── routes/           # API маршруты
│   ├── auth.py           # Авторизация
│   ├── config.py         # Конфигурация
│   ├── db.py             # Подключение к БД
│   └── email_service.py  # Email уведомления
├── frontend/             # React + Vite + TailwindCSS
├── db/                   # SQL миграции
│   ├── init.sql          # Начальная схема (для новых БД)
│   ├── migrate_all.sql   # Все миграции v3-v6 (для обновления)
│   └── migrate_v*.sql    # Отдельные миграции
├── admin.html            # Админ-панель (SPA)
├── bot.py                # Telegram бот
├── server.py             # Точка входа бэкенда
├── docker-compose.yml    # Продакшн конфиг
├── nginx-ssl.conf        # Nginx с SSL
├── Dockerfile.*          # Докерфайлы
└── .env.example          # Шаблон переменных окружения
```
