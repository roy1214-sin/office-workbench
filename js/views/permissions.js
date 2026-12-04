/* =============================================================
 * views/permissions.js —— 权限分级 / 用户与角色管理
 * 支持：新增 / 编辑 / 删除用户、启用停用、修改角色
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
  // 新增用户时按顺序取色
  var PALETTE = ['#1f3a5f', '#2b5c8a', '#3a8fb7', '#4a9c8c', '#7a5c9c', '#b7791f', '#c0504d', '#5b8c5a', '#8a6d3b', '#3f8a72'];

  /* ---------- 工具 ---------- */
  function refresh() {
    C.renderShell(document.getElementById('app'));
    App.router.render();
  }
  function activeAdminCount() {
    return App.store.all('users').filter(function (u) { return u.role === 'admin' && u.active; }).length;
  }
  // 是否为「最后一名启用中的管理员」
  function isLastActiveAdmin(u) {
    return !!u && u.role === 'admin' && u.active && activeAdminCount() <= 1;
  }

  /* ---------- 新增 / 编辑用户表单 ---------- */
  function openUserForm(user) {
    var isEdit = !!user;
    var me = App.store.getCurrentUserId();
    var isSelf = isEdit && user.id === me;
    var d = user || { name: '', dept: App.auth.dept(), title: '', account: '', role: 'employee', active: true };

    var roleOpts = ROLES.map(function (r) {
      return '<option value="' + r.k + '"' + (d.role === r.k ? ' selected' : '') + '>' + r.t + '</option>';
    }).join('');
    var activeOpts = '<option value="true"' + (d.active !== false ? ' selected' : '') + '>启用</option>' +
      '<option value="false"' + (d.active === false ? ' selected' : '') + '>停用</option>';

    var body =
      '<div class="form-grid">' +
        '<label class="field"><span>姓名 *</span><input id="uf-name" type="text" value="' + C.escapeHtml(d.name || '') + '" placeholder="请输入姓名"></label>' +
        '<label class="field"><span>部门</span><input id="uf-dept" type="text" value="' + C.escapeHtml(d.dept || '') + '"></label>' +
        '<label class="field"><span>职位</span><input id="uf-title" type="text" value="' + C.escapeHtml(d.title || '') + '"></label>' +
        '<label class="field"><span>账号 *</span><input id="uf-account" type="text" value="' + C.escapeHtml(d.account || '') + '" placeholder="必填，如 zhangsan"></label>' +
        '<label class="field"><span>密码</span><input id="uf-password" type="text" value="' + (isEdit ? '' : '123456') + '" placeholder="' + (isEdit ? '留空表示不修改' : '默认 123456') + '"></label>' +
        '<label class="field"><span>角色</span><select id="uf-role"' + (isSelf ? ' disabled' : '') + '>' + roleOpts + '</select></label>' +
        '<label class="field"><span>状态</span><select id="uf-active"' + (isSelf ? ' disabled' : '') + '>' + activeOpts + '</select></label>' +
      '</div>' +
      (isSelf ? '<p class="muted small">不能修改当前登录账号的角色与状态。</p>' : '');

    C.openModal({
      title: isEdit ? '编辑用户' : '新增用户',
      body: body,
      buttons: [
        { text: '取消', className: 'btn-ghost' },
        {
          text: '保存', className: 'btn-primary', onClick: function () {
            var name = document.getElementById('uf-name').value.trim();
            if (!name) { C.toast('请输入姓名', 'error'); return false; }
            var dept = document.getElementById('uf-dept').value.trim();
            var title = document.getElementById('uf-title').value.trim();
            var account = document.getElementById('uf-account').value.trim();
            if (!account) { C.toast('请输入账号', 'error'); return false; }
            // 账号不可与现有用户重复
            var dup = App.store.all('users').filter(function (x) { return !(isEdit && x.id === user.id); }).some(function (x) { return (x.account || '') === account; });
            if (dup) { C.toast('账号已存在，请更换', 'error'); return false; }
            var password = document.getElementById('uf-password').value;
            var role = document.getElementById('uf-role').value;
            var active = document.getElementById('uf-active').value === 'true';

            // 当前登录账号不允许改角色 / 停用自己
            if (isSelf) { role = user.role; active = user.active; }

            if (isEdit) {
              // 最后一名启用中的管理员不可被降级或停用
              if (user.role === 'admin' && user.active && isLastActiveAdmin(user) && (role !== 'admin' || !active)) {
                C.toast('至少需保留一名启用中的管理员，操作已阻止', 'error');
                return false;
              }
              var patch = { name: name, dept: dept, title: title, account: account, role: role, active: active };
              if (password) patch.password = password; // 留空表示不修改
              App.store.update('users', user.id, patch);
              App.store.addLog('权限管理', '编辑用户', name, '更新用户：' + C.roleLabel(role) + '，' + (active ? '启用' : '停用'));
              C.toast('已保存用户信息', 'success');
            } else {
              var color = PALETTE[App.store.all('users').length % PALETTE.length];
              App.store.insert('users', {
                id: App.store.uid('u'), name: name, dept: dept, title: title,
                account: account, password: password || '123456', role: role, active: active, color: color
              });
              App.store.addLog('权限管理', '新增用户', name, '新增用户：' + C.roleLabel(role) + '，' + (active ? '启用' : '停用'));
              C.toast('已新增用户', 'success');
            }
            refresh();
          }
        }
      ]
    });
  }

  /* ---------- 删除用户 ---------- */
  function deleteUser(user) {
    if (!user) return;
    if (user.id === App.store.getCurrentUserId()) {
      C.toast('不能删除当前登录用户', 'error');
      return;
    }
    if (isLastActiveAdmin(user)) {
      C.toast('不能删除最后一名启用中的管理员', 'error');
      return;
    }
    C.confirm('确定删除用户「' + user.name + '」吗？删除后不可恢复。', function () {
      App.store.remove('users', user.id);
      App.store.addLog('权限管理', '删除用户', user.name, '删除用户：' + user.name);
      C.toast('已删除用户', 'success');
      refresh();
    }, { title: '删除用户', okText: '删除', okClass: 'btn-danger' });
  }

  /* ---------- 主渲染 ---------- */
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
        '<td><span class="user-cell">' + C.avatar(u, 26) + ' ' + C.escapeHtml(u.name) + (isSelf ? ' <span class="tag tag-ghost">当前</span>' : '') + '</span></td>' +
        '<td>' + C.escapeHtml(u.dept || '—') + '</td>' +
        '<td>' + C.escapeHtml(u.title || '—') + '</td>' +
        '<td>' + C.escapeHtml(u.account || '—') + '</td>' +
        '<td>' + roleSel + '</td>' +
        '<td>' + activeChk + '</td>' +
        '<td class="ops">' +
          '<button class="btn btn-mini btn-ghost" data-edit="' + u.id + '">编辑</button>' +
          '<button class="btn btn-mini btn-danger" data-del="' + u.id + '">删除</button>' +
        '</td>' +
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
      '<div class="view-head"><div><h2>权限管理</h2><p class="muted">管理系统用户、角色与权限分级（仅管理员可见）。支持新增 / 编辑 / 删除用户。</p></div></div>' +
      '<div class="card"><div class="card-head"><h3>用户与角色</h3>' +
        '<div class="head-actions"><span class="muted">共 ' + users.length + ' 个用户</span>' +
        '<button class="btn btn-primary" id="user-add">＋ 新增用户</button></div></div>' +
      '<div class="card-body no-pad"><table class="data-table"><thead><tr>' +
        '<th>姓名</th><th>部门</th><th>职位</th><th>账号</th><th>角色</th><th>状态</th><th>操作</th>' +
      '</tr></thead>' +
      '<tbody>' + userRows + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-head"><h3>角色 - 权限矩阵</h3></div>' +
      '<div class="card-body no-pad"><table class="data-table matrix-table"><thead>' + matrixHead + '</thead><tbody>' + matrixBody + '</tbody></table></div></div>';

    // 新增用户
    var addBtn = document.getElementById('user-add');
    if (addBtn) addBtn.onclick = function () { openUserForm(null); };

    // 编辑 / 删除
    container.querySelectorAll('[data-edit]').forEach(function (b) {
      b.onclick = function () { openUserForm(App.store.find('users', b.getAttribute('data-edit'))); };
    });
    container.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () { deleteUser(App.store.find('users', b.getAttribute('data-del'))); };
    });

    // 修改角色（含最后管理员保护）
    container.querySelectorAll('.role-select').forEach(function (sel) {
      sel.onchange = function () {
        var uid = sel.getAttribute('data-uid');
        if (uid === me) { C.toast('不能修改当前登录账号的角色', 'error'); refresh(); return; }
        var u = App.store.find('users', uid);
        if (!u) return;
        if (u.role === 'admin' && u.active && sel.value !== 'admin' && isLastActiveAdmin(u)) {
          C.toast('至少需保留一名启用中的管理员，操作已阻止', 'error');
          refresh();
          return;
        }
        var oldLabel = C.roleLabel(u.role);
        App.store.update('users', uid, { role: sel.value });
        App.store.addLog('权限管理', '修改角色', u.name, oldLabel + ' → ' + C.roleLabel(sel.value));
        C.toast('已更新「' + u.name + '」的角色', 'success');
        refresh();
      };
    });

    // 启用 / 停用（含最后管理员保护）
    container.querySelectorAll('.active-chk').forEach(function (chk) {
      chk.onchange = function () {
        var uid = chk.getAttribute('data-uid');
        if (uid === me) { C.toast('不能停用当前登录账号', 'error'); refresh(); return; }
        var u = App.store.find('users', uid);
        if (!u) return;
        var willActive = chk.checked;
        if (!willActive && u.role === 'admin' && u.active && isLastActiveAdmin(u)) {
          C.toast('至少需保留一名启用中的管理员，操作已阻止', 'error');
          refresh();
          return;
        }
        App.store.update('users', uid, { active: willActive });
        App.store.addLog('权限管理', willActive ? '启用用户' : '停用用户', u.name, (willActive ? '启用' : '停用') + '用户 ' + u.name);
        C.toast('已' + (willActive ? '启用' : '停用') + '用户', 'success');
        refresh();
      };
    });
  }

  App.views.permissions = { render: render };
  App.router.register('permissions', render);
})();
