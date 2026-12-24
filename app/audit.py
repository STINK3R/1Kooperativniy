"""What admins do in the cooperative and in the game, sent to RefSale's register.

One register for the owner: RefSale's admin → «Реестр». Every request that
changes something through /api/admin/* (and an admin's reply in the shared
support chat) becomes a line there: what, on which record, the request body
and, for edits and deletions, the record as it was before. RefSale reads who
did it from the admin session itself (see routes/audit_log.py there), so the
name cannot be made up here.

The line is sent after the answer, from a small background queue: a slow
RefSale does not hold the admin up. What could not be delivered goes to the
backend's log in full.
"""
import json
import queue
import re
import threading
import time

from flask import g, request

from .db import get_db, _row_to_dict

_MUTATING = {"POST", "PUT", "PATCH", "DELETE"}
_SECRET_KEYS = re.compile(r"pass|token|secret|pem", re.I)
MAX_FIELDS = 100

# path piece -> (what it is, table a snapshot is read from)
_THINGS = {
    "categories": ("категория", "coop_categories"),
    "subcategories": ("подкатегория", "coop_subcategories"),
    "products": ("товар", "coop_products"),
    "product-images": ("фото товара", "coop_product_images"),
    "orders": ("заказ", "coop_orders"),
    "suppliers": ("поставщик", "coop_suppliers"),
    "music": ("трек", "coop_music"),
    "users": ("участник", "coop_users"),
    "reviews": ("отзыв", "coop_reviews"),
    "subscriptions": ("подписка", "coop_subscriptions"),
    "forums/posts": ("сообщение форума", "coop_forum_posts"),
    "forums": ("форум", "coop_forums"),
    "payment-templates": ("реквизиты", "coop_payment_templates"),
    "promo-codes": ("промокод", "coop_promo_codes"),
    "quick-codes": ("код быстрого заказа", "coop_quick_order_codes"),
    "quick-orders": ("быстрый заказ", "coop_quick_orders"),
    "public-chat": ("сообщение общего чата", "coop_public_chat"),
    "order-messages": ("сообщение чата заказа", "coop_order_messages"),
    "support/messages": ("сообщение поддержки", "coop_support_messages"),
    "support/tickets": ("обращение", "coop_support_tickets"),
    "vip/products": ("VIP-товар", "coop_vip_products"),
    "vip/orders": ("VIP-заказ", "coop_vip_orders"),
    "vip/categories": ("VIP-категория", "coop_vip_categories"),
    "vip/subcategories": ("VIP-подкатегория", "coop_vip_subcategories"),
    "vip/suppliers": ("VIP-поставщик", "coop_vip_suppliers"),
    "vip/payment-templates": ("VIP-реквизиты", "coop_vip_payment_templates"),
    "seller/products": ("товар продавца", "coop_seller_products"),
    "seller/orders": ("заказ продавца", "coop_seller_orders"),
}
_VERBS = {"POST": "Создание", "PUT": "Изменение", "PATCH": "Изменение", "DELETE": "Удаление"}
_SPECIAL = [
    ("PATCH", r"^/api/admin/settings$", "Изменение настроек"),
    ("POST", r"^/api/admin/upload$", "Загрузка файла"),
    ("POST", r"^/api/admin/users/create-vip$", "Создание VIP-участника"),
    ("PATCH", r"^/api/admin/users/\d+/approve$", "Участник одобрен"),
    ("PATCH", r"^/api/admin/users/\d+/block$", "Участник заблокирован"),
    ("PATCH", r"^/api/admin/users/\d+/unblock$", "Участник разблокирован"),
    ("PATCH", r"^/api/admin/users/\d+/vip-seller$", "Права VIP-продавца"),
    ("PATCH", r"^/api/admin/users/\d+/seller$", "Права продавца"),
    ("PATCH", r"^/api/admin/users/\d+/vip$", "Статус VIP"),
    ("PATCH", r"^/api/admin/users/\d+/admin-note$", "Заметка об участнике"),
    ("POST", r"^/api/admin/orders/\d+/messages$", "Ответ в чате заказа"),
    ("POST", r"^/api/admin/products/\d+/images$", "Добавление фото товара"),
    ("POST", r"^/api/admin/product-images/\d+/set-main$", "Смена обложки товара"),
    ("PATCH", r"^/api/admin/support/tickets/\d+/status$", "Статус обращения"),
    ("POST", r"^/api/support/tickets/\d+/messages$", "Ответ в обращении"),
]
_SPECIAL = [(m, re.compile(p), label) for m, p, label in _SPECIAL]
_THING_RX = re.compile(r"^/api/(?:admin/)?(" + "|".join(sorted(map(re.escape, _THINGS), key=len, reverse=True)) + r")(?:/(\d+))?(?:/|$)")


def too_many_fields() -> bool:
    """No admin form has this many fields at the top: padding would push what
    a request really changes out of the register."""
    body = request.get_json(silent=True)
    return isinstance(body, dict) and len(body) > MAX_FIELDS


def _mask(value, depth=0):
    if isinstance(value, dict):
        return {str(k)[:80]: ("***" if _SECRET_KEYS.search(str(k)) else _mask(v, depth + 1)) for k, v in value.items()}
    if isinstance(value, list):
        return [_mask(v, depth + 1) for v in value[:100]]
    if isinstance(value, str) and (value.startswith("data:") or len(value) > 2000):
        # A picture sent inside the request, or a very long text
        return value[:60] + f"… ({len(value)} символов)" if value.startswith("data:") else value[:2000] + "…"
    return value


def _snapshot(table: str, record_id: str):
    try:
        with get_db() as cur:
            cur.execute(f"SELECT * FROM {table} WHERE id = %s", (int(record_id),))
            row = _row_to_dict(cur.fetchone())
        return _mask(row) if row else None
    except Exception as e:
        print(f"[audit] snapshot {table}#{record_id}: {e}")
        return None


def _settings_before():
    body = request.get_json(silent=True)
    keys = [str(k)[:100] for k in body] if isinstance(body, dict) else []
    try:
        with get_db() as cur:
            cur.execute("SELECT key, value FROM coop_settings WHERE key = ANY(%s)", (keys,))
            was = {r["key"]: r["value"] for r in cur.fetchall()}
        return _mask({k: was.get(k, "") for k in keys})
    except Exception as e:
        print(f"[audit] settings snapshot: {e}")
        return None


def before_request():
    path = request.path
    if request.method not in _MUTATING or path.startswith("/api/admin/sso/"):
        return
    if not path.startswith("/api/admin/"):
        from .auth import is_admin_request
        if not re.match(r"^/api/support/tickets/\d+/messages$", path) or not is_admin_request():
            return
    if not getattr(g, "admin_payload", None):
        return
    body = request.get_json(silent=True)
    details = {}
    if body is not None:
        details["body"] = _mask(body)
    if request.files:
        details["files"] = [f.filename for f in request.files.values() if f and f.filename][:20]
    line = {"section": "kokon", "label": "", "entity_id": "", "snapshot": None, "details": details}
    if path.startswith("/api/admin/poker/"):
        action = str(body.get("action") or "")[:40] if isinstance(body, dict) else ""
        line.update(section="poker", action="poker." + (action or path.rsplit("/", 1)[-1]), label="Игра")
        if isinstance(body, dict):
            line["entity_id"] = str(body.get("id") or body.get("user_id") or body.get("player_id") or "")[:20]
    else:
        thing = _THING_RX.match(path)
        what, table, record_id = "", "", ""
        if thing:
            what, table = _THINGS[thing.group(1)]
            record_id = thing.group(2) or ""
        label = next((lb for m, rx, lb in _SPECIAL if m == request.method and rx.match(path)), "")
        line.update(
            action="kokon." + request.method.lower(), entity_id=record_id,
            label=label or (f"{_VERBS[request.method]}: {what}" if what else f"{request.method} {path}"),
        )
        if path == "/api/admin/settings":
            line["snapshot"] = _settings_before()
        elif table and record_id and request.method != "POST":
            line["snapshot"] = _snapshot(table, record_id)
    g.audit_line = line


def after_request(response):
    line = getattr(g, "audit_line", None)
    if not line:
        return response
    g.audit_line = None
    try:
        data = response.get_json(silent=True) if response.is_json else None
        if isinstance(data, dict):
            if response.status_code >= 400:
                line["details"]["error"] = str(data.get("error") or "")[:500]
                if line["section"] == "poker" and data.get("error"):
                    line["label"] = f"Игра: не выполнено. {str(data['error'])[:200]}"
            elif line["section"] == "poker" and data.get("message"):
                # The game says in words what it did
                line["label"] = f"Игра: {str(data['message'])[:200]}"
            if not line["entity_id"] and data.get("id") is not None:
                line["entity_id"] = str(data["id"])[:20]
        if line["label"] == "Игра":
            line["label"] = f"Игра: действие «{line['action'][6:]}»"
        line.update(
            sid=str(g.admin_payload.get("sid") or ""), status=response.status_code, method=request.method, path=request.path,
            ip=(request.headers.get("X-Real-IP") or request.remote_addr or "")[:64],
            user_agent=(request.headers.get("User-Agent") or "")[:500],
        )
        _send(line)
    except Exception as e:
        print(f"[audit] line failed: {e}")
    return response


_queue: "queue.Queue[dict]" = queue.Queue(maxsize=1000)
_worker_lock = threading.Lock()
_worker: threading.Thread | None = None


def _send(line: dict):
    global _worker
    with _worker_lock:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_deliver, daemon=True, name="admin-audit")
            _worker.start()
    try:
        _queue.put_nowait(line)
    except queue.Full:
        _to_log(line, "queue is full")


def _to_log(line: dict, why: str):
    safe = {k: v for k, v in line.items() if k != "sid"}
    print(f"[audit] not delivered ({why}): {json.dumps(safe, ensure_ascii=False, default=str)[:8000]}", flush=True)


def _deliver():
    from .refsale_sso import refsale_internal
    while True:
        line = _queue.get()
        why = ""
        for pause in (0, 2, 10):
            time.sleep(pause)
            try:
                if refsale_internal("/api/internal/admin-audit", line, timeout=6).get("ok"):
                    why = ""
                    break
                why = "unexpected answer"
            except Exception as e:
                why = str(e)
        if why:
            _to_log(line, why)
