/* =============================================================
 * auth.js —— 当前用户 / 角色 / 权限判断
 * ============================================================= */
(function () {
  'use strict';

  var App = (window.App = window.App || {});
  var auth = (App.auth = {});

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

  // 切换演示身份
  auth.login = function (id) {
    var u = auth.userById(id);
    if (!u) return false;
    App.store.setCurrentUserId(id);
    App.store.addLog('系统', '切换身份', '用户', '切换当前登录用户为 ' + u.name);
    return true;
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
