/* =============================================================
 * auth.js —— 当前用户 / 角色 / 权限判断
 * ============================================================= */
(function () {
  'use strict';

  var App = (window.App = window.App || {});
  var auth = (App.auth = {});
  // 登录 token 存储键（不使用 officework_ 前缀，避免被 store 的 snapshot 同步进后端状态）
  var TOKEN_KEY = 'office_auth_token';

  // 各菜单可见角色
  var MENU_ROLES = {
    dashboard: ['employee', 'manager', 'admin'],
    tasks: ['employee', 'manager', 'admin'],
    docs: ['employee', 'manager', 'admin'],
    meetings: ['employee', 'manager', 'admin'],
    approvals: ['employee', 'manager', 'admin'],
    ledger: ['employee', 'manager', 'admin'],
    notifications: ['employee', 'manager', 'admin'],
    permissions: ['admin'],
    logs: ['admin', 'manager']
  };

  auth.currentUser = function () {
    return App.store.find('users', App.store.getCurrentUserId());
  };
  auth.userById = function (id) {
    return App.store.find('users', id);
  };
  auth.users = function () {
    return App.store.all('users');
  };
  auth.role = function () {
    var u = auth.currentUser();
    return u ? u.role : 'employee';
  };
  auth.dept = function () {
    var u = auth.currentUser();
    return u ? u.dept : '';
  };
  auth.isAdmin = function () { return auth.role() === 'admin'; };
  auth.isManager = function () { return auth.role() === 'manager'; };
  auth.isEmployee = function () { return auth.role() === 'employee'; };
  auth.isManagerOrAdmin = function () { return auth.isAdmin() || auth.isManager(); };

  auth.userName = function (id) {
    var u = auth.userById(id);
    return u ? u.name : '未知用户';
  };

  /* ---------- 登录 / 会话（走后端校验） ---------- */
  auth.getToken = function () {
    try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  };
  auth.setToken = function (t) {
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e) { console.error('[auth] 保存 token 失败', e); }
  };
  auth.clearToken = function () {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
  };

  // 账号密码登录：同步 XHR 调用 POST /api/login
  auth.login = function (account, password) {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/login', false);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify({ account: account, password: password }));
      var body = {};
      try { body = xhr.responseText ? JSON.parse(xhr.responseText) : {}; } catch (e) { body = {}; }
      if (xhr.status === 200 && body && body.ok) {
        auth.setToken(body.token);
        App.store.setCurrentUserId(body.user.id);
        App.store.addLog('系统', '登录', body.user.name, '用户登录系统');
        return { ok: true, user: body.user };
      }
      return { ok: false, error: (body && body.error) || '登录失败' };
    } catch (e) {
      console.error('[auth] 登录失败', e);
      return { ok: false, error: '无法连接服务器' };
    }
  };

  // 用已保存 token 校验会话并恢复登录；失败返回 null
  auth.checkSession = function () {
    var token = auth.getToken();
    if (!token) return null;
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', '/api/session', false);
      xhr.setRequestHeader('X-Token', token);
      xhr.send(null);
      if (xhr.status === 200) {
        var body = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        if (body && body.ok && body.user) {
          App.store.setCurrentUserId(body.user.id);
          return body.user;
        }
      }
      auth.clearToken();
      return null;
    } catch (e) {
      console.error('[auth] 会话校验失败', e);
      return null;
    }
  };

  auth.logout = function () {
    var token = auth.getToken();
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/logout', false);
      if (token) xhr.setRequestHeader('X-Token', token);
      xhr.send(null);
    } catch (e) {
      console.error('[auth] 登出请求失败', e);
    }
    auth.clearToken();
  };

  auth.canSeeMenu = function (key) {
    var roles = MENU_ROLES[key] || ['admin'];
    return roles.indexOf(auth.role()) >= 0;
  };

  /* ---------- 任务权限 ---------- */
  auth.canViewTask = function (task) {
    if (!task) return false;
    var u = auth.currentUser();
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return task.dept === u.dept || task.assigneeId === u.id || task.creatorId === u.id;
    return task.assigneeId === u.id || task.creatorId === u.id;
  };
  auth.canEditTask = function (task) {
    if (!task) return false;
    var u = auth.currentUser();
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return task.dept === u.dept;
    return task.assigneeId === u.id || task.creatorId === u.id;
  };

  /* ---------- 文档权限 ---------- */
  auth.canViewDoc = function (doc) {
    if (!doc) return false;
    var u = auth.currentUser();
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return doc.dept === u.dept || doc.ownerId === u.id;
    return doc.ownerId === u.id;
  };
  auth.canEditDoc = function (doc) {
    if (!doc) return false;
    var u = auth.currentUser();
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'manager') return doc.dept === u.dept;
    return doc.ownerId === u.id;
  };

  /* ---------- 审批权限 ---------- */
  auth.canApprove = function () { return auth.isManagerOrAdmin(); };

  // 某审批实例当前节点是否轮到当前用户审批
  auth.isMyApproval = function (inst) {
    if (!inst || inst.status !== '审批中') return false;
    if (!auth.canApprove()) return false;
    var node = inst.chain && inst.chain[inst.currentNode];
    return !!node && node.approverId === App.store.getCurrentUserId();
  };

  /* ---------- 管理权限 ---------- */
  auth.canManageUsers = function () { return auth.isAdmin(); };
  auth.canViewLogs = function () { return auth.isAdmin() || auth.isManager(); };
  auth.canManageTemplates = function () { return auth.isAdmin(); };
})();
