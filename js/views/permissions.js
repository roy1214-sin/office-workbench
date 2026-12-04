/* =============================================================
 * views/permissions.js —— 权限分级 / 用户与角色管理
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  var MATRIX = [
    { name: '工作台', roles: ['employee', 'manager', 'admin'] },
    { name: '任务管理（本人/本部门）', roles: ['employee', 'manager', 'admin'] },
    { name: '文档协同（本人/本部门）', roles: ['employee', 'manager', 'admin'] },
    { name: '会议管理', roles: ['employee', 'manager', 'admin'] },
    { name: '审批中心（发起申请）', roles: ['employee', 'manager', 'admin'] },
    { name: '审批操作（审批人）', roles: ['manager', 'admin'] },
    { name: '台账查看', roles: ['employee', 'manager', 'admin'] },
    { name: '台账新增/编辑/导入', roles: ['manager', 'admin'] },
    { name: '台账配置 / 新建台账', roles: ['admin'] },
    { name: '消息中心', roles: ['employee', 'manager', 'admin'] },
    { name: '表单设计', roles: ['admin'] },
    { name: '权限管理', roles: ['admin'] },
    { name: '操作日志（全量/本部门）', roles: ['manager', 'admin'] }
  ];
  var ROLES = [{ k: 'employee', t: '普通员工' }, { k: 'manager', t: '部门主管' }, { k: 'admin', t: '管理员' }];

  function render(container) {
    if (!App.auth.canManageUsers()) { C.toast('无权限访问权限管理', 'error'); App.router.go('dashboard'); return; }
    var me = App.store.getCurrentUserId();
    var users = App.store.all('users');

    var userRows = users.map(function (u) {
      var isSelf = u.id === me;
      var roleSel = '<select class="role-select" data-uid="' + u.id + '"' + (isSelf ? ' disabled' : '') + '>' +
        ROLES.map(function (r) { return '<option value="' + r.k + '"' + (u.role === r.k ? ' selected' : '') + '>' + r.t + '</option>'; }).join('') + '</select>';
      var activeChk = '<label class="switch"><input type="checkbox" class="active-chk" data-uid="' + u.id + '"' + (u.active ? ' checked' : '') + (isSelf ? ' disabled' : '') + '><span></span>' +
        (u.active ? '<em>启用</em>' : '<em class="text-muted">停用</em>') + '</label>';
      return '<tr>' +
        '<td><span class="user-cell">' + C.avatar(u, 26) + ' ' + C.escapeHtml(u.name) + (isSelf ? '<span class="tag tag-ghost">当前</span>' : '') + '</span></td>' +
        '<td>' + C.escapeHtml(u.dept) + '</td>' +
        '<td>' + C.escapeHtml(u.title || '—') + '</td>' +
        '<td>' + roleSel + '</td>' +
        '<td>' + activeChk + '</td>' +
        '</tr>';
    }).join('');

    var matrixHead = '<tr><th>功能 / 权限</th>' + ROLES.map(function (r) { return '<th>' + r.t + '</th>'; }).join('') + '</tr>';
    var matrixBody = MATRIX.map(function (row) {
      return '<tr><td>' + C.escapeHtml(row.name) + '</td>' + ROLES.map(function (r) {
        var ok = row.roles.indexOf(r.k) >= 0;
        return '<td class="' + (ok ? 'perm-yes' : 'perm-no') + '">' + (ok ? '✔' : '—') + '</td>';
      }).join('') + '</tr>';
    }).join('');

    container.innerHTML =
      '<div class="view-head"><div><h2>权限管理</h2><p class="muted">管理系统用户、角色与权限分级（仅管理员可见）。</p></div></div>' +
      '<div class="card"><div class="card-head"><h3>用户与角色</h3><span class="muted">共 ' + users.length + ' 个用户</span></div>' +
      '<div class="card-body no-pad"><table class="data-table"><thead><tr><th>姓名</th><th>部门</th><th>职位</th><th>角色</th><th>状态</th></tr></thead>' +
      '<tbody>' + userRows + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-head"><h3>角色 - 权限矩阵</h3></div>' +
      '<div class="card-body no-pad"><table class="data-table matrix-table"><thead>' + matrixHead + '</thead><tbody>' + matrixBody + '</tbody></table></div></div>';

    container.querySelectorAll('.role-select').forEach(function (sel) {
      sel.onchange = function () {
        var uid = sel.getAttribute('data-uid');
        if (uid === me) { C.toast('不能修改当前登录账号的角色', 'error'); render(container); return; }
        var u = App.store.find('users', uid);
        var oldLabel = C.roleLabel(u.role);
        App.store.update('users', uid, { role: sel.value });
        App.store.addLog('权限管理', '修改角色', u.name, oldLabel + ' → ' + C.roleLabel(sel.value));
        C.toast('已更新「' + u.name + '」的角色', 'success');
        render(container);
      };
    });
    container.querySelectorAll('.active-chk').forEach(function (chk) {
      chk.onchange = function () {
        var uid = chk.getAttribute('data-uid');
        if (uid === me) { C.toast('不能停用当前登录账号', 'error'); render(container); return; }
        var u = App.store.find('users', uid);
        App.store.update('users', uid, { active: chk.checked });
        App.store.addLog('权限管理', chk.checked ? '启用用户' : '停用用户', u.name, (chk.checked ? '启用' : '停用') + '用户 ' + u.name);
        C.toast('已' + (chk.checked ? '启用' : '停用') + '用户', 'success');
        C.renderShell(document.getElementById('app'));
        App.router.render();
      };
    });
  }

  App.views.permissions = { render: render };
  App.router.register('permissions', render);
})();
