#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
server.py —— 企业内网「高效办公一体化工作台」简易后端服务

仅使用 Python 3 标准库：http.server / socketserver / sqlite3 / json。
同时提供：
  1) REST API（整份应用状态的读写）
  2) 静态文件服务（前端 index.html / css / js 等）
使用 SQLite 持久化到项目根目录 data.db 的 kv 表。

启动：
    python3 server.py 8000        # 端口默认 8000，绑定 0.0.0.0
"""

import os
import sys
import json
import sqlite3
import secrets
import time
import threading
from urllib.parse import urlparse, unquote
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# ---------------------------------------------------------------------------
# 路径与常量
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, 'data.db')
DEFAULT_PORT = 8000
STATE_KEY = 'app_state'

# 明确的 Content-Type 映射（其余交由 mimetypes 兜底）
CONTENT_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
}

# SQLite 并发保护：多线程下串行访问数据库，避免写入冲突
_db_lock = threading.Lock()

# 内存会话表：token -> {userId, expires}
SESSIONS = {}
_sessions_lock = threading.Lock()
SESSION_TTL = 8 * 3600  # 8 小时


# ---------------------------------------------------------------------------
# SQLite 数据层
# ---------------------------------------------------------------------------
def _db_connect():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.execute('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)')
    return conn


def db_get_state():
    """返回保存的整份状态 JSON 字符串；不存在返回 None。"""
    with _db_lock:
        conn = _db_connect()
        try:
            row = conn.execute('SELECT v FROM kv WHERE k = ?', (STATE_KEY,)).fetchone()
            return row[0] if row else None
        finally:
            conn.close()


def db_set_state(state_text):
    """整体覆盖保存整份状态 JSON 字符串。"""
    with _db_lock:
        conn = _db_connect()
        try:
            conn.execute(
                'INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)',
                (STATE_KEY, state_text)
            )
            conn.commit()
        finally:
            conn.close()


def db_reset():
    """清空保存的状态。"""
    with _db_lock:
        conn = _db_connect()
        try:
            conn.execute('DELETE FROM kv WHERE k = ?', (STATE_KEY,))
            conn.commit()
        finally:
            conn.close()


# ---------------------------------------------------------------------------
# 用户 / 会话辅助
# ---------------------------------------------------------------------------
def _load_users():
    """从保存的整份状态中解析出 users 列表。"""
    state = db_get_state()
    if not state:
        return []
    try:
        obj = json.loads(state)
        if isinstance(obj, dict) and isinstance(obj.get('users'), list):
            return obj['users']
    except Exception:  # noqa: BLE001
        pass
    return []


def _find_user_by_account(account):
    for u in _load_users():
        if u.get('account') == account:
            return u
    return None


def _find_user_by_id(user_id):
    for u in _load_users():
        if u.get('id') == user_id:
            return u
    return None


def _public_user(u):
    """对外返回的用户信息（不含密码）。"""
    return {
        'id': u.get('id'),
        'name': u.get('name'),
        'role': u.get('role'),
        'dept': u.get('dept'),
        'title': u.get('title'),
        'account': u.get('account'),
        'color': u.get('color'),
        'active': u.get('active', True),
    }


# ---------------------------------------------------------------------------
# HTTP 处理器
# ---------------------------------------------------------------------------
class Handler(BaseHTTPRequestHandler):
    server_version = 'GovWorkbench/1.0'
    protocol_version = 'HTTP/1.1'

    # 每个请求打印「方法 路径 → 状态码」
    def log_request(self, code='-', size='-'):
        try:
            print('%s %s -> %s' % (self.command, self.path, code), flush=True)
        except Exception:
            pass

    def log_message(self, fmt, *args):
        # 关闭默认详细日志，避免与上面的统一格式重复
        pass

    # ---- 响应工具 ----
    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _send_raw(self, body, content_type, status=200):
        if isinstance(body, str):
            body = body.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _read_body(self):
        try:
            length = int(self.headers.get('Content-Length', 0) or 0)
        except (TypeError, ValueError):
            length = 0
        return self.rfile.read(length) if length > 0 else b''

    # ---- 路由 ----
    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/health':
            self._send_json({'ok': True})
            return
        if path == '/api/state':
            state = db_get_state()
            if state:
                self._send_raw(state, 'application/json; charset=utf-8')
            else:
                self._send_json({})
            return
        if path == '/api/session':
            self._handle_session()
            return
        if path.startswith('/api/'):
            self._send_json({'error': 'not found'}, 404)
            return
        self._serve_static(path)

    def do_PUT(self):
        path = urlparse(self.path).path
        if path == '/api/state':
            self._handle_state_write()
            return
        if path.startswith('/api/'):
            self._send_json({'error': 'not found'}, 404)
            return
        self._send_json({'error': 'method not allowed'}, 405)

    def do_POST(self):
        path = urlparse(self.path).path
        if path == '/api/state':
            self._handle_state_write()
            return
        if path == '/api/reset':
            db_reset()
            self._send_json({'ok': True})
            return
        if path == '/api/health':
            self._send_json({'ok': True})
            return
        if path == '/api/login':
            self._handle_login()
            return
        if path == '/api/logout':
            self._handle_logout()
            return
        if path.startswith('/api/'):
            self._send_json({'error': 'not found'}, 404)
            return
        self._send_json({'error': 'method not allowed'}, 405)

    # ---- 登录 / 会话 ----
    def _handle_login(self):
        raw = self._read_body()
        try:
            data = json.loads(raw.decode('utf-8')) if raw else {}
        except Exception:  # noqa: BLE001
            data = {}
        if not isinstance(data, dict):
            data = {}
        account = str(data.get('account', '') or '')
        password = str(data.get('password', '') or '')

        user = _find_user_by_account(account)
        if not user or user.get('password') != password:
            self._send_json({'ok': False, 'error': '账号或密码错误'}, 401)
            return
        if user.get('active') is False:
            self._send_json({'ok': False, 'error': '账号已停用'}, 403)
            return

        token = secrets.token_hex(16)
        with _sessions_lock:
            SESSIONS[token] = {'userId': user.get('id'), 'expires': time.time() + SESSION_TTL}
        self._send_json({'ok': True, 'token': token, 'user': _public_user(user)})

    def _handle_session(self):
        token = self.headers.get('X-Token', '') or ''
        now = time.time()
        user_id = None
        with _sessions_lock:
            sess = SESSIONS.get(token)
            if sess and sess.get('expires', 0) > now:
                user_id = sess.get('userId')
            elif token in SESSIONS:
                SESSIONS.pop(token, None)

        if not user_id:
            self._send_json({'ok': False}, 401)
            return
        user = _find_user_by_id(user_id)
        if not user:
            with _sessions_lock:
                SESSIONS.pop(token, None)
            self._send_json({'ok': False}, 401)
            return
        self._send_json({'ok': True, 'user': _public_user(user)})

    def _handle_logout(self):
        token = self.headers.get('X-Token', '') or ''
        with _sessions_lock:
            SESSIONS.pop(token, None)
        self._send_json({'ok': True})

    # ---- 状态写入 ----
    def _handle_state_write(self):
        raw = self._read_body()
        try:
            text = raw.decode('utf-8') if raw else ''
            obj = json.loads(text) if text.strip() else {}
            if not isinstance(obj, dict):
                raise ValueError('state 必须是 JSON 对象')
            db_set_state(json.dumps(obj, ensure_ascii=False))
            self._send_json({'ok': True})
        except Exception as exc:  # noqa: BLE001
            self._send_json({'error': 'invalid json: %s' % exc}, 400)

    # ---- 静态文件 ----
    def _serve_static(self, path):
        if path in ('', '/'):
            path = '/index.html'

        # 防路径穿越：拒绝任何包含 .. 的路径段
        if '..' in path.split('/'):
            self._send_json({'error': 'forbidden'}, 403)
            return

        rel = unquote(path).lstrip('/')
        full = os.path.normpath(os.path.join(BASE_DIR, rel))

        # 再次确认规范化后仍位于 BASE_DIR 内
        if full != BASE_DIR and not full.startswith(BASE_DIR + os.sep):
            self._send_json({'error': 'forbidden'}, 403)
            return

        # 禁止直接下载后端源码与数据库文件
        name = os.path.basename(full)
        if name in ('server.py', 'data.db') or name.startswith('data.db'):
            self._send_json({'error': 'forbidden'}, 403)
            return

        if not os.path.isfile(full):
            self._send_json({'error': 'not found'}, 404)
            return

        ext = os.path.splitext(full)[1].lower()
        content_type = CONTENT_TYPES.get(ext)
        if not content_type:
            import mimetypes
            content_type = mimetypes.guess_type(full)[0] or 'application/octet-stream'
        try:
            with open(full, 'rb') as fh:
                data = fh.read()
        except Exception:  # noqa: BLE001
            self._send_json({'error': 'read error'}, 500)
            return
        self._send_raw(data, content_type, 200)


# ---------------------------------------------------------------------------
# 启动
# ---------------------------------------------------------------------------
def main():
    port = DEFAULT_PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            print('端口参数无效，使用默认端口 %d' % DEFAULT_PORT, flush=True)
            port = DEFAULT_PORT

    server = ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print('服务已启动：http://0.0.0.0:%d/  数据文件：%s' % (port, DB_PATH), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n正在关闭服务...', flush=True)
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
