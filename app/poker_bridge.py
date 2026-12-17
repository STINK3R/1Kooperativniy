"""
Bridge from the cooperative's admin panel to the dice game's own PHP code.

Tournament administration moves real coins (refunds, prizes) and walks the
bracket, and all of that logic lives in PHP. Rather than duplicate it here, the
backend talks FastCGI straight to the game's php-fpm (poker:9000) and runs
internal/admin_api.php. That path never goes through nginx (which also blocks
/poker/internal/ from outside), and every request is signed with the shared
SERVER_SECRET, so php-fpm being reachable on the compose network is not enough
to call it.
"""

import hashlib
import hmac
import json
import os
import socket
import struct
import time

from .config import SECRET_KEY

_FCGI_BEGIN, _FCGI_END, _FCGI_PARAMS, _FCGI_STDIN, _FCGI_STDOUT, _FCGI_STDERR = 1, 3, 4, 5, 6, 7
_REQUEST_ID = 1


class PokerBridgeError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def _record(kind: int, content: bytes) -> bytes:
    """One or more FastCGI records (a record carries at most 65535 bytes)."""
    if not content:
        return struct.pack('!BBHHBx', 1, kind, _REQUEST_ID, 0, 0)
    out = b''
    for i in range(0, len(content), 65535):
        chunk = content[i:i + 65535]
        pad = (8 - len(chunk) % 8) % 8
        out += struct.pack('!BBHHBx', 1, kind, _REQUEST_ID, len(chunk), pad) + chunk + b'\0' * pad
    return out


def _pair(name: str, value: str) -> bytes:
    n, v = name.encode(), value.encode()

    def size(b: bytes) -> bytes:
        return struct.pack('!B', len(b)) if len(b) < 128 else struct.pack('!I', len(b) | 0x80000000)
    return size(n) + size(v) + n + v


def _read_exact(sock: socket.socket, n: int) -> bytes:
    buf = b''
    while len(buf) < n:
        part = sock.recv(n - len(buf))
        if not part:
            raise PokerBridgeError('Сервер игры оборвал соединение')
        buf += part
    return buf


def _fastcgi(host: str, port: int, params: dict, body: bytes, timeout: float) -> tuple[int, bytes]:
    sock = socket.create_connection((host, port), timeout=timeout)
    try:
        begin = struct.pack('!BBHHBx', 1, _FCGI_BEGIN, _REQUEST_ID, 8, 0) + struct.pack('!HB5x', 1, 0)
        encoded = b''.join(_pair(k, str(v)) for k, v in params.items())
        sock.sendall(begin + _record(_FCGI_PARAMS, encoded) + _record(_FCGI_PARAMS, b'')
                     + (_record(_FCGI_STDIN, body) if body else b'') + _record(_FCGI_STDIN, b''))
        stdout = b''
        while True:
            _ver, kind, _rid, length, pad = struct.unpack('!BBHHBx', _read_exact(sock, 8))
            content = _read_exact(sock, length) if length else b''
            if pad:
                _read_exact(sock, pad)
            if kind == _FCGI_STDOUT:
                stdout += content
            elif kind == _FCGI_STDERR and content:
                print(f"[poker-bridge] php: {content[:500].decode('utf-8', 'replace')}")
            elif kind == _FCGI_END:
                break
    finally:
        sock.close()
    head, _, payload = stdout.partition(b'\r\n\r\n')
    status = 200
    for line in head.split(b'\r\n'):
        if line.lower().startswith(b'status:'):
            try:
                status = int(line.split(b':', 1)[1].strip().split(b' ')[0])
            except ValueError:
                pass
    return status, payload


def call(op: str, data: dict | None = None, admin: str = 'Администратор') -> tuple[int, dict]:
    """Run one operation of internal/admin_api.php and return (status, json)."""
    host = os.environ.get('POKER_FPM_HOST', 'poker')
    port = int(os.environ.get('POKER_FPM_PORT', '9000'))
    root = os.environ.get('POKER_FPM_ROOT', '/var/www/poker').rstrip('/')
    body = json.dumps({'op': op, 'data': data or {}, 'admin': admin}, ensure_ascii=False).encode()
    ts = str(int(time.time()))
    signature = hmac.new(SECRET_KEY.encode(), f'poker-admin:{ts}.'.encode() + body, hashlib.sha256).hexdigest()
    params = {
        'GATEWAY_INTERFACE': 'CGI/1.1', 'SERVER_PROTOCOL': 'HTTP/1.1', 'SERVER_SOFTWARE': 'coop-bridge',
        'REQUEST_METHOD': 'POST', 'CONTENT_TYPE': 'application/json', 'CONTENT_LENGTH': str(len(body)),
        'SCRIPT_FILENAME': f'{root}/internal/admin_api.php', 'SCRIPT_NAME': '/poker/internal/admin_api.php',
        'REQUEST_URI': '/poker/internal/admin_api.php', 'DOCUMENT_URI': '/poker/internal/admin_api.php',
        'DOCUMENT_ROOT': root, 'QUERY_STRING': '', 'REMOTE_ADDR': '127.0.0.1', 'SERVER_NAME': 'poker', 'SERVER_PORT': '80',
        'HTTP_X_COOP_TIMESTAMP': ts, 'HTTP_X_COOP_SIGNATURE': signature,
    }
    try:
        status, payload = _fastcgi(host, port, params, body, timeout=20)
    except (OSError, PokerBridgeError) as e:
        print(f"[poker-bridge] {host}:{port} unavailable: {e}")
        raise PokerBridgeError('Сервер игры недоступен', 503) from e
    try:
        result = json.loads(payload.decode('utf-8') or '{}')
    except ValueError:
        print(f"[poker-bridge] bad reply ({status}): {payload[:300]!r}")
        raise PokerBridgeError('Сервер игры ответил с ошибкой', 502)
    return status, result
