"""
poker-live: instant table updates for the dice game (Server-Sent Events).

A browser at a table keeps one connection here:

    GET /live?t=<pass>        (nginx: /kokonkoop/poker/live)

When something changes at a table (a roll, a score, a bot move, a player
joining, a chat message), the PHP game sends one small UDP datagram

    "<room>:<kind>:<unix time>:<signature>"   kind = state | chat

and every browser watching that table gets

    event: room
    data: {"kind": "state"}

and then fetches the new state through the game's usual API. No game data
passes through here, only "table N changed", so a lost datagram costs at most
one slow poll on the client.

Passes and datagrams are signed with a key derived from SERVER_SECRET (the
same derivation as poker/includes/live.php). A pass names one table and one
player and expires after a few hours. Only the standard library is used.
"""
import asyncio
import base64
import hashlib
import hmac
import json
import os
import signal
import time
import urllib.parse

SECRET = os.environ.get("SERVER_SECRET", "").strip()
KEY = hmac.new(SECRET.encode(), b"poker-live", hashlib.sha256).digest()
HTTP_PORT = int(os.environ.get("LIVE_HTTP_PORT", "8090"))
UDP_PORT = int(os.environ.get("LIVE_UDP_PORT", "8091"))
MAX_CLIENTS = int(os.environ.get("LIVE_MAX_CLIENTS", "5000"))
PER_USER = 3          # tabs of one player at once (the game closes hidden ones)
PING_SECONDS = 20     # keeps proxies and mobile networks from closing an idle stream
QUEUE_SIZE = 8        # a client this far behind just refetches once

rooms: dict[int, set[asyncio.Queue]] = {}
per_user: dict[int, int] = {}
stats = {"clients": 0, "published": 0, "bad_packets": 0}
streams: set[asyncio.StreamWriter] = set()


def _b64decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def check_pass(token: str) -> tuple[int, int] | None:
    """(room, user) for a valid unexpired pass, else None."""
    try:
        payload, sig = token.split(".", 1)
        good = hmac.new(KEY, payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(good, sig):
            return None
        data = json.loads(_b64decode(payload))
        if int(data["e"]) < time.time():
            return None
        room, user = int(data["r"]), int(data["u"])
        return (room, user) if room > 0 and user > 0 else None
    except Exception:
        return None


def broadcast(room: int, kind: str) -> None:
    for q in list(rooms.get(room, ())):
        try:
            q.put_nowait(kind)
        except asyncio.QueueFull:
            pass  # far behind: it will fetch the state anyway


class Publisher(asyncio.DatagramProtocol):
    def datagram_received(self, data: bytes, addr) -> None:
        try:
            room, kind, ts, sig = data.decode("ascii").split(":")
            msg = f"{room}:{kind}:{ts}"
            good = hmac.new(KEY, b"pub:" + msg.encode(), hashlib.sha256).hexdigest()[:32]
            if (not hmac.compare_digest(good, sig) or kind not in ("state", "chat")
                    or abs(time.time() - int(ts)) > 30):
                raise ValueError
        except Exception:
            stats["bad_packets"] += 1
            return
        stats["published"] += 1
        broadcast(int(room), kind)


async def reply(writer: asyncio.StreamWriter, code: int, text: str = "") -> None:
    reason = {200: "OK", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 503: "Service Unavailable"}.get(code, "Error")
    body = text.encode()
    writer.write(f"HTTP/1.1 {code} {reason}\r\nContent-Type: text/plain; charset=utf-8\r\n"
                 f"Content-Length: {len(body)}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".encode() + body)
    try:
        await writer.drain()
    finally:
        writer.close()


async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)
    except Exception:
        writer.close()
        return
    if len(head) > 8192:
        return await reply(writer, 400)
    parts = head.split(b"\r\n", 1)[0].decode("latin-1").split(" ")
    if len(parts) < 3 or parts[0] != "GET":
        return await reply(writer, 405)
    url = urllib.parse.urlsplit(parts[1])
    if url.path.endswith("/health"):
        return await reply(writer, 200, json.dumps(stats))
    if not url.path.endswith("/live"):
        return await reply(writer, 404)
    who = check_pass(urllib.parse.parse_qs(url.query).get("t", [""])[0])
    if not who:
        return await reply(writer, 403, "pass expired")
    room, user = who
    if stats["clients"] >= MAX_CLIENTS or per_user.get(user, 0) >= PER_USER:
        return await reply(writer, 503)

    q: asyncio.Queue = asyncio.Queue(maxsize=QUEUE_SIZE)
    rooms.setdefault(room, set()).add(q)
    per_user[user] = per_user.get(user, 0) + 1
    stats["clients"] += 1
    streams.add(writer)
    gone = asyncio.ensure_future(reader.read(1))  # the browser closing the tab ends this read
    try:
        writer.write(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\n"
                     b"Cache-Control: no-store\r\nX-Accel-Buffering: no\r\nConnection: close\r\n\r\n"
                     b"retry: 3000\nevent: hello\ndata: {}\n\n")
        await writer.drain()
        while True:
            get = asyncio.ensure_future(q.get())
            done, _ = await asyncio.wait({get, gone}, timeout=PING_SECONDS, return_when=asyncio.FIRST_COMPLETED)
            if get in done:
                kinds = {get.result()}
                while not q.empty():
                    kinds.add(q.get_nowait())  # a burst of changes — one event per kind
                for kind in sorted(kinds):
                    writer.write(f'event: room\ndata: {{"kind":"{kind}"}}\n\n'.encode())
            else:
                get.cancel()
                if gone in done:
                    break
                writer.write(b": ping\n\n")
            await writer.drain()
    except Exception:
        pass
    finally:
        gone.cancel()
        streams.discard(writer)
        watchers = rooms.get(room)
        if watchers is not None:
            watchers.discard(q)
            if not watchers:
                rooms.pop(room, None)
        per_user[user] -= 1
        if per_user[user] <= 0:
            per_user.pop(user, None)
        stats["clients"] -= 1
        writer.close()


async def main() -> None:
    if len(SECRET) < 16:
        raise SystemExit("poker-live: SERVER_SECRET is not set")
    loop = asyncio.get_running_loop()
    await loop.create_datagram_endpoint(Publisher, local_addr=("0.0.0.0", UDP_PORT))
    server = await asyncio.start_server(handle, "0.0.0.0", HTTP_PORT, limit=16384, backlog=1024)
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    print(f"poker-live: http :{HTTP_PORT}, udp :{UDP_PORT}", flush=True)
    await stop.wait()
    # Остановка (docker stop): закрыть открытые потоки, иначе wait_closed() ждёт их вечно,
    # а браузеры сразу переходят на опрос и переподключаются к новому процессу
    server.close()
    for w in list(streams):
        w.close()
    try:
        await asyncio.wait_for(server.wait_closed(), 5)
    except asyncio.TimeoutError:
        pass


if __name__ == "__main__":
    asyncio.run(main())
