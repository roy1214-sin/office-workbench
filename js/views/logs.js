/* =============================================================
 * views/logs.js —— 操作日志
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  var state = { module: '', user: '', kw: '', page: 1 };
  var PAGE_SIZE = 10;

  function visibleLogs() {
    var logs = App.store.all('logs').slice();
    if (App.auth.isManager() && !App.auth.isAdmin()) {
      var deptUsers = App.store.all('users').filter(function (u) { return u.dept === App.auth.dept(); }).map(function (u) { return u.id; });
      logs = logs.filter(function (l) { return deptUsers.indexOf(l.userId) >= 0 || l.userId === App.store.getCurrentUserId(); });
    }
    return logs.sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
  }

  function render(container) {
    if (!App.auth.canViewLogs()) { C.toast('无权限访问操作日志', 'error'); App.router.go('dashboard'); return; }
    var all = visibleLogs();
    var modules = [];
    all.forEach(function (l) { if (modules.indexOf(l.module) < 0) modules.push(l.module); });
    var usersMap = {};
    all.forEach(function (l) { usersMap[l.userId] = l.userName; });

    var filtered = all.filter(function (l) {
      if (state.module && l.module !== state.module) return false;
      if (state.user && l.userId !== state.user) return false;
      if (state.kw) {
        var hay = (l.action + ' ' + l.target + ' ' + l.detail + ' ' + l.userName).toLowerCase();
        if (hay.indexOf(state.kw.toLowerCase()) < 0) return false;
      }
      return true;
    });

    var totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    var pageRows = filtered.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);

    var moduleOpts = '<option value="">全部模块</option>' + modules.map(function (m) {
      return '<option value="' + C.escapeHtml(m) + '"' + (state.module === m ? ' selected' : '') + '>' + C.escapeHtml(m) + '</option>';
    }).join('');
    var userOpts = '<option value="">全部操作人</option>' + Object.keys(usersMap).map(function (id) {
      return '<option value="' + id + '"' + (state.user === id ? ' selected' : '') + '>' + C.escapeHtml(usersMap[id]) + '</option>';
    }).join('');

    var rows = pageRows.map(function (l) {
      return '<tr>' +
        '<td class="nowrap">' + C.fmtDateTime(l.at) + '</td>' +
        '<td>' + C.escapeHtml(l.userName) + '</td>' +
        '<td>' + C.escapeHtml(l.module) + '</td>' +
        '<td>' + C.escapeHtml(l.action) + '</td>' +
        '<td>' + C.escapeHtml(l.target || '—') + '</td>' +
        '<td class="detail-cell">' + C.escapeHtml(l.detail || '—') + '</td>' +
        '</tr>';
    }).join('');

    var pager = '';
    for (var p = 1; p <= totalPages; p++) {
      pager += '<button class="page-btn ' + (p === state.page ? 'active' : '') + '" data-page="' + p + '">' + p + '</button>';
    }

    container.innerHTML =
      '<div class="view-head"><div><h2>操作日志</h2><p class="muted">记录系统每次关键操作，支持按模块、操作人、关键字筛选。</p></div>' +
        '<div class="head-actions"><span class="muted">共 ' + filtered.length + ' 条记录</span></div></div>' +
      '<div class="card"><div class="ledger-toolbar">' +
        '<select id="log-module">' + moduleOpts + '</select>' +
        '<select id="log-user">' + userOpts + '</select>' +
        '<input id="log-kw" class="lg-search" type="text" placeholder="关键字搜索动作/对象/详情" value="' + C.escapeHtml(state.kw) + '">' +
        '<button class="btn btn-mini" id="log-clear">重置</button>' +
      '</div>' +
      '<div class="card-body no-pad table-scroll"><table class="data-table"><thead><tr>' +
        '<th>时间</th><th>操作人</th><th>模块</th><th>动作</th><th>对象</th><th>详情</th>' +
      '</tr></thead><tbody>' + (rows || '<tr><td colspan="6" class="empty-cell">暂无日志记录</td></tr>') + '</tbody></table></div>' +
      '<div class="pager" id="log-pager">' + pager + '</div></div>';

    document.getElementById('log-module').onchange = function (e) { state.module = e.target.value; state.page = 1; render(container); };
    document.getElementById('log-user').onchange = function (e) { state.user = e.target.value; state.page = 1; render(container); };
    var kw = document.getElementById('log-kw');
    kw.onkeydown = function (e) { if (e.key === 'Enter') { state.kw = kw.value; state.page = 1; render(container); } };
    document.getElementById('log-clear').onclick = function () { state = { module: '', user: '', kw: '', page: 1 }; render(container); };
    container.querySelectorAll('[data-page]').forEach(function (b) {
      b.onclick = function () { state.page = Number(b.getAttribute('data-page')); render(container); };
    });
  }

  App.views.logs = { render: render };
  App.router.register('logs', render);
})();
