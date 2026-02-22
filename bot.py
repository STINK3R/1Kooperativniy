#!/usr/bin/env python3
"""
1Кооперативный — Telegram Bot (Python, polling)
Запуск: python bot.py
Требования: pip install -r requirements.txt
"""

import os
import re
import json
import html
import time
import logging
import asyncio
from datetime import datetime
from collections import defaultdict
from typing import Optional

import httpx
from dotenv import load_dotenv
from telegram import (
    Update, InlineKeyboardButton, InlineKeyboardMarkup, BotCommand
)
from telegram.ext import (
    ApplicationBuilder, CommandHandler, CallbackQueryHandler,
    ContextTypes,
)
from telegram.constants import ParseMode

# ──────────────────────────────────────────────
# Config & Security
# ──────────────────────────────────────────────
load_dotenv()

BOT_TOKEN: str = os.environ.get("TELEGRAM_BOT_TOKEN", "")
SUPABASE_URL: str = os.environ.get("SUPABASE_URL", "")
SUPABASE_KEY: str = os.environ.get("SUPABASE_KEY", "")
# Support multiple admins: comma-separated chat IDs in TELEGRAM_ADMIN_CHAT_IDS
# Also supports legacy TELEGRAM_ADMIN_CHAT_ID (single value)
_raw_admins = os.environ.get("TELEGRAM_ADMIN_CHAT_IDS") or os.environ.get("TELEGRAM_ADMIN_CHAT_ID", "")
ADMIN_CHAT_IDS: set[str] = {cid.strip() for cid in _raw_admins.split(",") if cid.strip()}
WEBSITE_URL: str = os.environ.get("WEBSITE_URL", "")

if not BOT_TOKEN or not SUPABASE_URL or not SUPABASE_KEY:
    raise SystemExit("❌ Заполните .env файл: TELEGRAM_BOT_TOKEN, SUPABASE_URL, SUPABASE_KEY")

# Rate limiting
RATE_LIMIT = 15
_rate_store: dict[int, list[float]] = defaultdict(list)

# Order notification polling
ORDER_POLL_INTERVAL = 15  # seconds
_last_notified_order_id: int = 0
_poll_task: asyncio.Task | None = None

STATUS_MAP = {
    "new": "🆕 Новый",
    "processing": "⏳ В обработке",
    "done": "✅ Выполнен",
    "cancelled": "❌ Отменён",
}

WELCOME_TEXT = (
    "🏪 <b>1Кооперативный — Бот</b>\n\n"
    "Добро пожаловать! Этот бот — ваш личный помощник "
    "в кооперативе <b>1Кооперативный</b>.\n\n"
    "🔔 <b>Что умеет бот:</b>\n"
    "  • Уведомления о новых заказах\n"
    "  • Просмотр истории заказов\n"
    "  • Проверка статуса доставки\n"
    "  • Информация о сроках доставки\n\n"
    "Выберите действие ниже 👇"
)

HELP_TEXT = (
    "🏪 <b>1Кооперативный — Справка</b>\n\n"
    "<b>Команды:</b>\n"
    "/start — привязать аккаунт\n"
    "/orders — мои последние заказы\n"
    "/status 42 — статус заказа\n"
    "/help — эта справка\n\n"
    "<b>Как это работает:</b>\n"
    "1. Зарегистрируйтесь на сайте\n"
    "2. Нажмите /start для привязки\n"
    "3. Оформите заказ на сайте\n"
    "4. Получайте уведомления здесь!\n\n"
    "При вопросах обращайтесь к администратору."
)

# ──────────────────────────────────────────────
# Logging
# ──────────────────────────────────────────────
logging.basicConfig(
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger("coop_bot")

# ──────────────────────────────────────────────
# Supabase REST helper (async, httpx)
# ──────────────────────────────────────────────
_http: Optional[httpx.AsyncClient] = None


def _get_http() -> httpx.AsyncClient:
    global _http
    if _http is None or _http.is_closed:
        _http = httpx.AsyncClient(
            base_url=f"{SUPABASE_URL}/rest/v1/",
            headers={
                "apikey": SUPABASE_KEY,
                "Authorization": f"Bearer {SUPABASE_KEY}",
                "Content-Type": "application/json",
                "Prefer": "return=representation",
            },
            timeout=15.0,
        )
    return _http


async def supa_get(path: str) -> list | dict | None:
    try:
        r = await _get_http().get(path)
        r.raise_for_status()
        return r.json()
    except Exception as e:
        logger.error("Supabase GET %s → %s", path, e)
        return None


async def supa_patch(path: str, body: dict) -> list | dict | None:
    try:
        r = await _get_http().patch(path, json=body)
        r.raise_for_status()
        return r.json()
    except Exception as e:
        logger.error("Supabase PATCH %s → %s", path, e)
        return None


# ──────────────────────────────────────────────
# Security helpers
# ──────────────────────────────────────────────
def sanitize(text: str, max_len: int = 200) -> str:
    return html.escape(text.strip())[:max_len]


def is_safe_id(value: str) -> bool:
    return bool(re.fullmatch(r"\d{1,10}", value))


def rate_limited(user_id: int) -> bool:
    now = time.time()
    window = [t for t in _rate_store[user_id] if now - t < 60]
    _rate_store[user_id] = window
    if len(window) >= RATE_LIMIT:
        return True
    _rate_store[user_id].append(now)
    return False


def is_admin(chat_id: int) -> bool:
    return str(chat_id) in ADMIN_CHAT_IDS


def get_display_name(user: dict) -> str:
    parts = (user.get("full_name") or "").split()
    return parts[1] if len(parts) > 1 else (parts[0] if parts else "")


# ──────────────────────────────────────────────
# Inline keyboards
# ──────────────────────────────────────────────
def main_menu_kb(is_linked: bool = True) -> InlineKeyboardMarkup:
    buttons = []
    if WEBSITE_URL:
        buttons.append([InlineKeyboardButton("🌐 Сайт кооператива", url=WEBSITE_URL)])
    if is_linked:
        buttons.append([InlineKeyboardButton("📦 Мои заказы", callback_data="orders")])
        buttons.append([
            InlineKeyboardButton("👤 Мой профиль", callback_data="profile"),
            InlineKeyboardButton("ℹ️ Помощь", callback_data="help"),
        ])
    else:
        buttons.append([InlineKeyboardButton("🔄 Попробовать снова", callback_data="start")])
        buttons.append([InlineKeyboardButton("ℹ️ Помощь", callback_data="help")])
    return InlineKeyboardMarkup(buttons)


def orders_kb(orders: list) -> InlineKeyboardMarkup:
    buttons = []
    for o in orders[:5]:
        oid = o.get("id", "?")
        status = STATUS_MAP.get(o.get("status", ""), o.get("status", ""))
        total = f'{o.get("total", 0):,.0f}'.replace(",", " ")
        buttons.append([
            InlineKeyboardButton(
                f"#{oid}  {status}  💰{total} ₽",
                callback_data=f"status_{oid}",
            )
        ])
    buttons.append([InlineKeyboardButton("⬅️ Назад", callback_data="menu")])
    return InlineKeyboardMarkup(buttons)


def back_to_orders_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("⬅️ К заказам", callback_data="orders")],
        [InlineKeyboardButton("🏠 Главное меню", callback_data="menu")],
    ])


def back_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("⬅️ Назад", callback_data="menu")],
    ])


# ──────────────────────────────────────────────
# Formatting helpers
# ──────────────────────────────────────────────
def fmt_price(val) -> str:
    return f"{int(val):,}".replace(",", " ") + " ₽"


def fmt_date(iso: str) -> str:
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).strftime("%d.%m.%Y")
    except Exception:
        return "—"


def fmt_order_items(raw_items: str) -> str:
    try:
        arr = json.loads(raw_items or "[]")
        lines = []
        for i in arr:
            qty = i.get("qty", 1)
            price = i.get("price")
            price_str = f" = {fmt_price(float(price) * qty)}" if price else ""
            lines.append(f"  • {i.get('name', '?')} × {qty}{price_str}")
        return "\n".join(lines)
    except Exception:
        return ""


# ──────────────────────────────────────────────
# User lookup
# ──────────────────────────────────────────────
async def find_user_by_tg(username: str) -> dict | None:
    safe = sanitize(username, 64)
    data = await supa_get(f"coop_users?telegram_username=eq.{safe}&limit=1")
    if isinstance(data, list) and data:
        return data[0]
    return None


# ──────────────────────────────────────────────
# /start — with already-linked detection
# ──────────────────────────────────────────────
async def cmd_start(update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
    msg = update.effective_message
    chat_id = update.effective_chat.id
    username = update.effective_user.username

    if rate_limited(update.effective_user.id):
        await msg.reply_text("⏳ Слишком много запросов. Подождите минуту.")
        return

    if not username:
        await msg.reply_text(
            "❌ У вас не установлен username в Telegram.\n\n"
            "Перейдите в <b>Настройки → Имя пользователя</b> и установите его, "
            "затем повторите /start.",
            parse_mode=ParseMode.HTML,
        )
        return

    user = await find_user_by_tg(username)
    if not user:
        await msg.reply_text(
            f"👋 Привет, @{username}!\n\n"
            f"Ваш Telegram пока не привязан к кооперативу.\n\n"
            f"Зарегистрируйтесь на сайте с username <b>@{username}</b>, "
            f"затем нажмите кнопку ниже.",
            parse_mode=ParseMode.HTML,
            reply_markup=main_menu_kb(is_linked=False),
        )
        return

    display = get_display_name(user)
    existing_chat_id = user.get("telegram_chat_id")

    # Already linked?
    if existing_chat_id and str(existing_chat_id) == str(chat_id):
        await msg.reply_text(
            f"👋 <b>{display}, ваш аккаунт уже привязан!</b>\n\n"
            f"👤 {user.get('full_name', '—')}\n"
            f"📱 {user.get('phone', '—')}\n"
            f"📍 {user.get('address', '—')}\n\n"
            f"Вы уже получаете уведомления о заказах.\n"
            f"Выберите действие ниже 👇",
            parse_mode=ParseMode.HTML,
            reply_markup=main_menu_kb(),
        )
        return

    # Link chat_id
    await supa_patch(f"coop_users?id=eq.{user['id']}", {"telegram_chat_id": str(chat_id)})

    await msg.reply_text(
        f"✅ <b>Аккаунт привязан!</b>\n\n"
        f"👤 {display}\n📱 {user.get('phone', '—')}\n📍 {user.get('address', '—')}\n\n"
        f"Теперь вы будете получать уведомления о заказах прямо в Telegram.",
        parse_mode=ParseMode.HTML,
        reply_markup=main_menu_kb(),
    )


# ──────────────────────────────────────────────
# /orders
# ──────────────────────────────────────────────
async def send_orders(chat_id: int, username: str, msg_obj, *, edit: bool = False) -> None:
    user = await find_user_by_tg(username)
    if not user:
        text = "❌ Аккаунт не найден. Зарегистрируйтесь на сайте."
        kb = main_menu_kb(is_linked=False)
        if edit:
            await msg_obj.edit_text(text, parse_mode=ParseMode.HTML, reply_markup=kb)
        else:
            await msg_obj.reply_text(text, parse_mode=ParseMode.HTML, reply_markup=kb)
        return

    data = await supa_get(f"coop_orders?user_id=eq.{user['id']}&order=created_at.desc&limit=5")
    if not isinstance(data, list) or not data:
        text = "📦 У вас пока нет заказов.\n\nОформите заказ на сайте — уведомление придёт сюда!"
        kb = back_kb()
        if edit:
            await msg_obj.edit_text(text, reply_markup=kb)
        else:
            await msg_obj.reply_text(text, reply_markup=kb)
        return

    lines = [f"📦 <b>Ваши заказы ({len(data)}):</b>\n"]
    lines.append("Нажмите на заказ для подробностей:\n")
    for o in data:
        date = fmt_date(o.get("created_at", ""))
        status = STATUS_MAP.get(o.get("status", ""), o.get("status", "Новый"))
        lines.append(f"🛒 #{o['id']} — {date} — {status} — <b>{fmt_price(o.get('total', 0))}</b>")

    text = "\n".join(lines)
    kb = orders_kb(data)
    if edit:
        await msg_obj.edit_text(text, parse_mode=ParseMode.HTML, reply_markup=kb)
    else:
        await msg_obj.reply_text(text, parse_mode=ParseMode.HTML, reply_markup=kb)


async def cmd_orders(update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
    if rate_limited(update.effective_user.id):
        await update.effective_message.reply_text("⏳ Подождите минуту.")
        return
    username = update.effective_user.username
    if not username:
        await update.effective_message.reply_text("❌ Установите username в настройках Telegram.")
        return
    await send_orders(update.effective_chat.id, username, update.effective_message)


# ──────────────────────────────────────────────
# /status <id>
# ──────────────────────────────────────────────
async def send_status(order_id: str, chat_id: int, username: str, msg_obj, *, edit: bool = False) -> None:
    if not is_safe_id(order_id):
        text = "❌ Некорректный номер заказа."
        if edit:
            await msg_obj.edit_text(text, reply_markup=back_to_orders_kb())
        else:
            await msg_obj.reply_text(text, reply_markup=back_to_orders_kb())
        return

    user_id = None
    if username:
        user = await find_user_by_tg(username)
        if user:
            user_id = user["id"]

    data = await supa_get(f"coop_orders?id=eq.{order_id}&limit=1")
    if not isinstance(data, list) or not data:
        text = f"❌ Заказ #{order_id} не найден."
        if edit:
            await msg_obj.edit_text(text, reply_markup=back_to_orders_kb())
        else:
            await msg_obj.reply_text(text, reply_markup=back_to_orders_kb())
        return

    o = data[0]
    if user_id and o.get("user_id") and o["user_id"] != user_id and not is_admin(chat_id):
        text = f"❌ Заказ #{order_id} не принадлежит вашему аккаунту."
        if edit:
            await msg_obj.edit_text(text, reply_markup=back_to_orders_kb())
        else:
            await msg_obj.reply_text(text, reply_markup=back_to_orders_kb())
        return

    date = fmt_date(o.get("created_at", ""))
    status = STATUS_MAP.get(o.get("status", ""), o.get("status", "Новый"))
    items = fmt_order_items(o.get("items", "[]"))

    lines = [
        f"🛒 <b>Заказ #{o['id']}</b> — {date}",
        f"Статус: {status}",
    ]
    if items:
        lines.append(f"\n📦 Состав:\n{items}")
    lines.append(f"\n💰 Итого: <b>{fmt_price(o.get('total', 0))}</b>")

    text = "\n".join(lines)
    if edit:
        await msg_obj.edit_text(text, parse_mode=ParseMode.HTML, reply_markup=back_to_orders_kb())
    else:
        await msg_obj.reply_text(text, parse_mode=ParseMode.HTML, reply_markup=back_to_orders_kb())


async def cmd_status(update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
    if rate_limited(update.effective_user.id):
        await update.effective_message.reply_text("⏳ Подождите минуту.")
        return
    parts = (update.effective_message.text or "").split()
    if len(parts) < 2:
        await update.effective_message.reply_text(
            "Использование: /status <номер заказа>\nПример: /status 42"
        )
        return
    username = update.effective_user.username or ""
    await send_status(parts[1], update.effective_chat.id, username, update.effective_message)


# ──────────────────────────────────────────────
# /help
# ──────────────────────────────────────────────
async def cmd_help(update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
    await update.effective_message.reply_text(
        HELP_TEXT,
        parse_mode=ParseMode.HTML,
        reply_markup=back_kb(),
    )


# ───────────────────────────────
# /menu
# ───────────────────────────────
async def cmd_menu(update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
    if rate_limited(update.effective_user.id):
        await update.effective_message.reply_text("⏳ Подождите минуту.")
        return
    username = update.effective_user.username or ""
    user = await find_user_by_tg(username) if username else None
    linked = user is not None
    await update.effective_message.reply_text(
        WELCOME_TEXT,
        parse_mode=ParseMode.HTML,
        reply_markup=main_menu_kb(is_linked=linked),
    )


# ──────────────────────────────────────────────
# Inline button handler
# ──────────────────────────────────────────────
async def on_callback(update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()

    uid = update.effective_user.id
    if rate_limited(uid):
        await query.edit_message_text("⏳ Слишком много запросов. Подождите минуту.")
        return

    data = query.data or ""
    username = update.effective_user.username or ""
    chat_id = update.effective_chat.id
    msg = query.message

    if data == "start":
        user = await find_user_by_tg(username) if username else None
        if not user:
            await msg.edit_text(
                f"❌ Аккаунт с username @{username} не найден.\n"
                f"Зарегистрируйтесь на сайте, затем нажмите кнопку.",
                parse_mode=ParseMode.HTML,
                reply_markup=main_menu_kb(is_linked=False),
            )
            return
        existing = user.get("telegram_chat_id")
        if existing and str(existing) == str(chat_id):
            display = get_display_name(user)
            await msg.edit_text(
                f"👋 <b>{display}, ваш аккаунт уже привязан!</b>\n\n"
                f"Вы уже получаете уведомления о заказах.\n"
                f"Выберите действие ниже 👇",
                parse_mode=ParseMode.HTML,
                reply_markup=main_menu_kb(),
            )
            return
        await supa_patch(f"coop_users?id=eq.{user['id']}", {"telegram_chat_id": str(chat_id)})
        display = get_display_name(user)
        await msg.edit_text(
            f"✅ <b>Аккаунт привязан!</b>\n\n"
            f"👤 {display}\n📱 {user.get('phone', '—')}\n📍 {user.get('address', '—')}\n\n"
            f"Теперь вы будете получать уведомления о заказах.",
            parse_mode=ParseMode.HTML,
            reply_markup=main_menu_kb(),
        )

    elif data == "orders":
        if not username:
            await msg.edit_text("❌ Установите username в настройках Telegram.")
            return
        await send_orders(chat_id, username, msg, edit=True)

    elif data.startswith("status_"):
        order_id = data.replace("status_", "")
        await send_status(order_id, chat_id, username, msg, edit=True)

    elif data == "help":
        await msg.edit_text(HELP_TEXT, parse_mode=ParseMode.HTML, reply_markup=back_kb())

    elif data == "profile":
        user = await find_user_by_tg(username) if username else None
        if not user:
            await msg.edit_text("❌ Аккаунт не найден.", reply_markup=back_kb())
            return
        display = get_display_name(user)
        reg_date = fmt_date(user.get("created_at", ""))
        await msg.edit_text(
            f"👤 <b>Ваш профиль</b>\n\n"
            f"📛 ФИО: {user.get('full_name', '—')}\n"
            f"📱 Телефон: {user.get('phone', '—')}\n"
            f"📍 Адрес: {user.get('address', '—')}\n"
            f"💬 Telegram: @{username}\n"
            f"📅 Регистрация: {reg_date}\n\n"
            f"Для изменения данных зайдите на сайт → Профиль.",
            parse_mode=ParseMode.HTML,
            reply_markup=back_kb(),
        )

    elif data == "menu":
        user = await find_user_by_tg(username) if username else None
        linked = user is not None
        await msg.edit_text(
            WELCOME_TEXT,
            parse_mode=ParseMode.HTML,
            reply_markup=main_menu_kb(is_linked=linked),
        )


# ──────────────────────────────────────────────
# Order notification polling (background job)
# ──────────────────────────────────────────────
async def poll_new_orders(app) -> None:
    """Background task: poll Supabase for new orders and send TG notifications."""
    global _last_notified_order_id
    bot = app.bot

    # On first run, get the latest order ID so we don't re-notify old orders
    initial = await supa_get("coop_orders?order=id.desc&limit=1&select=id")
    if isinstance(initial, list) and initial:
        _last_notified_order_id = initial[0].get("id", 0)
    logger.info("📡 Order polling started (last_id=%d)", _last_notified_order_id)

    # Fetch suppliers once for delivery info
    suppliers = await supa_get("coop_suppliers?select=*") or []
    products = await supa_get("coop_products?select=id,name,supplier_id") or []

    while True:
        await asyncio.sleep(ORDER_POLL_INTERVAL)
        try:
            new_orders = await supa_get(
                f"coop_orders?id=gt.{_last_notified_order_id}&order=id.asc&limit=10"
            )
            if not isinstance(new_orders, list) or not new_orders:
                continue

            for order in new_orders:
                oid = order.get("id", 0)
                if oid <= _last_notified_order_id:
                    continue
                _last_notified_order_id = oid

                full_name = order.get("full_name", "—")
                phone = order.get("phone", "—")
                address = order.get("address", "—")
                comment = order.get("comment", "")
                total = order.get("total", 0)
                user_id = order.get("user_id")

                # Parse items
                items_raw = order.get("items", "[]")
                try:
                    items = json.loads(items_raw) if isinstance(items_raw, str) else items_raw
                except Exception:
                    items = []

                items_list = "\n".join(
                    f"  • {i.get('name','?')} × {i.get('qty',1)} = {fmt_price(float(i.get('price',0)) * i.get('qty',1))}"
                    for i in items
                )

                # Build supplier breakdown for admin
                by_supp: dict[str, list] = {}
                for item in items:
                    prod = next((p for p in products if p.get("name") == item.get("name")), None)
                    sid = str(prod["supplier_id"]) if prod and prod.get("supplier_id") else "__none__"
                    by_supp.setdefault(sid, []).append(item)

                supp_sections = []
                for sid, sitems in by_supp.items():
                    if sid == "__none__":
                        continue
                    supplier = next((s for s in suppliers if str(s.get("id")) == sid), None)
                    if not supplier:
                        continue
                    slist = "\n".join(
                        f"  • {i.get('name','?')} × {i.get('qty',1)} = {fmt_price(float(i.get('price',0)) * i.get('qty',1))}"
                        for i in sitems
                    )
                    stotal = sum(float(i.get("price", 0)) * i.get("qty", 1) for i in sitems)
                    day = (supplier.get("delivery_day") or "—").strip()
                    supp_sections.append(
                        f"📦 <b>{supplier.get('name','')}</b>\n"
                        f"📅 Доставка: {day}\n"
                        f"{slist}\n"
                        f"💵 Подитог: <b>{fmt_price(stotal)}</b>"
                    )

                supp_block = ""
                if supp_sections:
                    supp_block = "\n\n━━━━━━━━━━━━━━━\n\n" + "\n\n━━━━━━━━━━━━━━━\n\n".join(supp_sections)

                # Look up user's TG info
                tg_info = ""
                user_chat_id = None
                if user_id:
                    udata = await supa_get(f"coop_users?id=eq.{user_id}&limit=1")
                    if isinstance(udata, list) and udata:
                        u = udata[0]
                        tg_un = u.get("telegram_username")
                        if tg_un:
                            tg_info = f"\n💬 Telegram: @{tg_un.replace('@','')}"
                        user_chat_id = u.get("telegram_chat_id")

                # ── Admin notification ──
                if ADMIN_CHAT_IDS:
                    admin_msg = (
                        f"┏━━━━━━━━━━━━━━━━━━━━━━┓\n"
                        f"   🛒 <b>НОВЫЙ ЗАКАЗ #{oid}</b>\n"
                        f"┗━━━━━━━━━━━━━━━━━━━━━━┛\n\n"
                        f"👤 <b>Клиент:</b> {full_name}\n"
                        f"📱 <b>Тел:</b> {phone}{tg_info}\n"
                        f"📍 <b>Адрес:</b> {address}"
                        f"{chr(10) + '💬 <b>Комментарий:</b> <i>' + comment + '</i>' if comment else ''}"
                        f"{supp_block}\n\n"
                        f"┌──────────────────────┐\n"
                        f"  💰 <b>ИТОГО: {fmt_price(total)}</b>\n"
                        f"└──────────────────────┘"
                    )
                    for admin_id in ADMIN_CHAT_IDS:
                        try:
                            await bot.send_message(
                                chat_id=admin_id, text=admin_msg, parse_mode=ParseMode.HTML,
                            )
                        except Exception as e:
                            logger.error("Admin notify #%d (chat %s): %s", oid, admin_id, e)

                # ── User notification ──
                if user_chat_id:
                    # Build delivery schedule for user
                    delivery_lines = []
                    for sid, sitems in by_supp.items():
                        if sid == "__none__":
                            continue
                        supplier = next((s for s in suppliers if str(s.get("id")) == sid), None)
                        if not supplier:
                            continue
                        names = ", ".join(i.get("name", "?") for i in sitems)
                        day = (supplier.get("delivery_day") or "—").strip()
                        delivery_lines.append(f"📌 <b>{day}</b> — {names}")

                    delivery_block = ""
                    if delivery_lines:
                        delivery_block = "\n\n📅 <b>Примерные сроки доставки:</b>\n" + "\n".join(delivery_lines)

                    user_msg = (
                        f"┏━━━━━━━━━━━━━━━━━━━━━━┓\n"
                        f"   ✅ <b>ЗАКАЗ #{oid} ПРИНЯТ!</b>\n"
                        f"┗━━━━━━━━━━━━━━━━━━━━━━┛\n\n"
                        f"📦 <b>Состав заказа:</b>\n{items_list}\n\n"
                        f"┌──────────────────────┐\n"
                        f"  💰 <b>ИТОГО: {fmt_price(total)}</b>\n"
                        f"└──────────────────────┘"
                        f"{delivery_block}\n\n"
                        f"📋 Статус заказа: /status {oid}"
                    )
                    try:
                        await bot.send_message(
                            chat_id=user_chat_id, text=user_msg, parse_mode=ParseMode.HTML,
                            reply_markup=InlineKeyboardMarkup([
                                [InlineKeyboardButton(f"📋 Заказ #{oid}", callback_data=f"status_{oid}")],
                                [InlineKeyboardButton("📦 Все заказы", callback_data="orders")],
                            ]),
                        )
                    except Exception as e:
                        logger.error("User notify #%d (chat %s): %s", oid, user_chat_id, e)

                logger.info("✅ Notified order #%d", oid)

        except Exception as e:
            logger.error("Order poll error: %s", e)


# ──────────────────────────────────────────────
# Startup & Shutdown
# ──────────────────────────────────────────────
async def post_init(app) -> None:
    global _poll_task
    await app.bot.set_my_commands([
        BotCommand("start", "Привязать аккаунт"),
        BotCommand("menu", "Главное меню"),
        BotCommand("orders", "Мои заказы"),
        BotCommand("status", "Статус заказа"),
        BotCommand("help", "Справка"),
    ])
    me = await app.bot.get_me()
    logger.info("✅ Бот @%s запущен (polling)", me.username)
    logger.info("   Supabase: %s", SUPABASE_URL)
    logger.info("   Website: %s", WEBSITE_URL or "(не задан)")
    logger.info("   Admins (%d): %s", len(ADMIN_CHAT_IDS), ", ".join(ADMIN_CHAT_IDS) if ADMIN_CHAT_IDS else "(не задан)")

    # Start order notification polling as background task
    _poll_task = asyncio.create_task(poll_new_orders(app))


async def shutdown(app) -> None:
    global _http, _poll_task
    if _poll_task and not _poll_task.done():
        _poll_task.cancel()
        try:
            await _poll_task
        except asyncio.CancelledError:
            pass
    if _http and not _http.is_closed:
        await _http.aclose()


def main() -> None:
    app = (
        ApplicationBuilder()
        .token(BOT_TOKEN)
        .post_init(post_init)
        .post_shutdown(shutdown)
        .build()
    )

    app.add_handler(CommandHandler("start", cmd_start))
    app.add_handler(CommandHandler("menu", cmd_menu))
    app.add_handler(CommandHandler("orders", cmd_orders))
    app.add_handler(CommandHandler("myorders", cmd_orders))
    app.add_handler(CommandHandler("status", cmd_status))
    app.add_handler(CommandHandler("help", cmd_help))
    app.add_handler(CallbackQueryHandler(on_callback))

    logger.info("🚀 Запуск бота...")
    app.run_polling(drop_pending_updates=True)


if __name__ == "__main__":
    main()
