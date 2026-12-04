/* =============================================================
 * components.js —— 公共组件
 * 顶部栏 / 侧边栏 / Toast / 模态框 / 确认框 /
 * 表格与徽标 / CSV / 日期工具 / 全局搜索
 * ============================================================= */
(function () {
  'use strict';

  var App = (window.App = window.App || {});
  var C = (App.components = {});

  /* ---- 菜单配置 ---- */
  var MENU = [
    { key: 'dashboard', label: '工作台', icon: '◧' },
    { key: 'tasks', label: '任务管理', icon: '☑' },
    { key: 'docs', label: '文档协同', icon: '▤' },
    { key: 'meetings', label: '会议管理', icon: '◷' },
    { key: 'approvals', label: '审批中心', icon: '✓' },
    { key: 'ledger', label: '台账管理', icon: '▦' },
    { key: 'notifications', label: '消息中心', icon: '✉' },
    { key: 'permissions', label: '权限管理', icon: '⚙' },
    { key: 'logs', label: '操作日志', icon: '☰' }
  ];
  C.MENU = MENU;

  C.menuLabel = function (key) {
    for (var i = 0; i < MENU.length; i++) if (MENU[i].key === key) return MENU[i].label;
    return '工作台';
  };

  /* ---- 转义 ---- */
  C.escapeHtml = function (str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  C.clone = function (obj) { return JSON.parse(JSON.stringify(obj)); };

  /* ---- Toast ---- */
  C.toast = function (message, type) {
    var box = document.getElementById('toast-container');
    if (!box) { box = document.createElement('div'); box.id = 'toast-container'; document.body.appendChild(box); }
    var t = document.createElement('div');
    t.className = 'toast toast-' + (type || 'info');
    t.textContent = message;
    box.appendChild(t);
    setTimeout(function () {
      if (t.parentNode) t.parentNode.removeChild(t);
    }, 2600);
  };

  /* ---- 模态框 ---- */
  C.openModal = function (opts) {
    opts = opts || {};
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    var modal = document.createElement('div');
    modal.className = 'modal' + (opts.size ? ' modal-' + opts.size : '');

    var head = document.createElement('div');
    head.className = 'modal-head';
    head.innerHTML = '<h3>' + C.escapeHtml(opts.title || '') + '</h3>';
    var closeBtn = document.createElement('button');
    closeBtn.className = 'modal-close';
    closeBtn.type = 'button';
    closeBtn.innerHTML = '&times;';
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'modal-body';
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);

    modal.appendChild(head);
    modal.appendChild(body);

    function close() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.removeEventListener('keydown', onKey);
      if (opts.onClose) opts.onClose();
    }
    function onKey(e) { if (e.key === 'Escape') close(); }

    if (opts.buttons && opts.buttons.length) {
      var foot = document.createElement('div');
      foot.className = 'modal-foot';
      opts.buttons.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn ' + (b.className || '');
        btn.textContent = b.text;
        btn.onclick = function () {
          var keep = b.onClick ? b.onClick(close, modal, body) : undefined;
          if (keep !== false) close();
        };
        foot.appendChild(btn);
      });
      modal.appendChild(foot);
    }

    closeBtn.onclick = close;
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    return { close: close, el: modal, body: body };
  };

  /* ---- 确认框 ---- */
  C.confirm = function (message, onConfirm, opts) {
    opts = opts || {};
    C.openModal({
      title: opts.title || '请确认',
      body: '<p class="confirm-text">' + C.escapeHtml(message) + '</p>',
      buttons: [
        { text: '取消', className: 'btn-ghost' },
        { text: opts.okText || '确定', className: opts.okClass || 'btn-danger', onClick: function () { if (onConfirm) onConfirm(); } }
      ]
    });
  };

  /* ---- 日期工具 ---- */
  function toDate(v) {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    var d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  C.toDate = toDate;
  C.fmtDate = function (v) {
    var d = toDate(v);
    if (!d) return v || '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  };
  C.fmtDateTime = function (v) {
    var d = toDate(v);
    if (!d) return v || '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  };
  C.todayStr = function () { return C.fmtDate(new Date()); };
  C.nowLocalInput = function () {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  };
  C.daysLeft = function (due) {
    var d = toDate(due);
    if (!d) return null;
    var now = new Date();
    var today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var due0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return Math.round((due0 - today0) / 86400000);
  };
  C.isOverdue = function (task) {
    if (!task || task.status === 'done' || !task.due) return false;
    var dl = C.daysLeft(task.due);
    return dl !== null && dl < 0;
  };

  /* ---- 徽标 ---- */
  C.priorityBadge = function (p) {
    var map = { high: ['高', 'pri-high'], medium: ['中', 'pri-medium'], low: ['低', 'pri-low'] };
    var m = map[p] || [p || '-', ''];
    return '<span class="tag ' + m[1] + '">' + m[0] + '</span>';
  };
  C.statusBadge = function (s) {
    var map = {
      todo: ['待办', 'st-todo'], doing: ['进行中', 'st-doing'], review: ['待审核', 'st-review'], done: ['已完成', 'st-done'],
      '审批中': ['审批中', 'st-doing'], '已通过': ['已通过', 'st-done'], '已驳回': ['已驳回', 'st-reject'],
      '未开始': ['未开始', 'st-todo'], '进行中': ['进行中', 'st-doing'], '已结束': ['已结束', 'st-done'],
      'high': ['高', 'pri-high'], 'medium': ['中', 'pri-medium'], 'low': ['低', 'pri-low']
    };
    var m = map[s] || [s || '-', ''];
    return '<span class="tag ' + m[1] + '">' + m[0] + '</span>';
  };
  C.avatar = function (user, size) {
    if (!user) return '';
    var ch = (user.name || '?').slice(-2);
    var first = (user.name || '?').slice(0, 1);
    var color = user.color || '#2b5c8a';
    var sz = size || 26;
    return '<span class="avatar" style="background:' + color + ';width:' + sz + 'px;height:' + sz + 'px;line-height:' + sz + 'px;font-size:' + Math.round(sz * 0.42) + 'px">' + C.escapeHtml(first) + '</span>';
  };
  C.userName = function (id) {
    var u = App.store.find('users', id);
    return u ? u.name : '未知用户';
  };

  /* ---- 进度条 ---- */
  C.progressBar = function (p) {
    p = Math.max(0, Math.min(100, Number(p) || 0));
    var cls = p >= 100 ? 'pg-done' : (p >= 60 ? 'pg-high' : '');
    return '<span class="progress-wrap"><span class="progress"><span class="progress-inner ' + cls + '" style="width:' + p + '%"></span></span><span class="progress-text">' + p + '%</span></span>';
  };

  /* ---- 纯 CSS 条形图 ---- */
  C.barChart = function (items, opts) {
    opts = opts || {};
    var colors = ['#2b5c8a', '#3a8fb7', '#4a9c8c', '#b7791f', '#7a5c9c', '#c0504d', '#5b8c5a', '#8a6d3b'];
    var max = 0;
    items.forEach(function (it) { if (Number(it.value) > max) max = Number(it.value); });
    if (opts.maxOverride) max = opts.maxOverride;
    if (max <= 0) max = 1;
    var html = '<div class="bar-chart">';
    if (!items.length) html += C.emptyState('暂无统计数据');
    items.forEach(function (it, i) {
      var v = Number(it.value) || 0;
      var w = Math.max(v > 0 ? 3 : 0, (v / max) * 100);
      var color = it.color || colors[i % colors.length];
      var disp = opts.valueFmt ? opts.valueFmt(v) : v;
      html += '<div class="bar-row">' +
        '<span class="bar-label" title="' + C.escapeHtml(it.label) + '">' + C.escapeHtml(it.label) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + w + '%;background:' + color + '"></span></span>' +
        '<span class="bar-value">' + C.escapeHtml(String(disp)) + '</span>' +
        '</div>';
    });
    html += '</div>';
    return html;
  };

  /* ---- 用户下拉选项 ---- */
  C.userOptions = function (selectedId, onlyActive) {
    var arr = App.store.all('users');
    var html = '';
    arr.forEach(function (u) {
      if (onlyActive && !u.active) return;
      html += '<option value="' + u.id + '"' + (u.id === selectedId ? ' selected' : '') + '>' + C.escapeHtml(u.name) + '（' + C.escapeHtml(u.dept) + '）</option>';
    });
    return html;
  };

  /* ---- CSV ---- */
  C.csvParse = function (text) {
    if (!text) return [];
    text = String(text).replace(/^\ufeff/, '');
    var rows = [], row = [], cur = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cur += '"'; i++; } else { inQ = false; }
        } else { cur += ch; }
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cur); cur = ''; }
        else if (ch === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
        else if (ch === '\r') { /* skip */ }
        else cur += ch;
      }
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return !(r.length === 1 && String(r[0]).trim() === ''); });
  };
  C.toCSV = function (headers, rows) {
    function esc(v) {
      v = v === null || v === undefined ? '' : String(v);
      if (/[",\n\r]/.test(v)) return '"' + v.replace(/"/g, '""') + '"';
      return v;
    }
    var lines = [headers.map(esc).join(',')];
    rows.forEach(function (r) { lines.push(r.map(esc).join(',')); });
    return lines.join('\r\n');
  };
  C.downloadCSV = function (filename, content) {
    var blob = new Blob(['\ufeff' + content], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  };

  /* ---- 空状态 ---- */
  C.emptyState = function (text) {
    return '<div class="empty-state">' + C.escapeHtml(text || '暂无数据') + '</div>';
  };

  /* ============================================================
   * 整体框架渲染（侧边栏 + 顶部栏 + 内容区）
   * ============================================================ */
  var BELL_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.7 21a2 2 0 0 1-3.4 0"></path></svg>';

  C.renderShell = function (root) {
    root = root || document.getElementById('app');
    var navHtml = '';
    MENU.forEach(function (m) {
      if (!App.auth.canSeeMenu(m.key)) return;
      navHtml += '<a class="nav-item" data-route="' + m.key + '" href="#' + m.key + '">' +
        '<span class="nav-icon">' + m.icon + '</span><span class="nav-label">' + m.label + '</span></a>';
    });

    var user = App.auth.currentUser();

    root.innerHTML =
      '<div class="layout">' +
        '<aside class="sidebar">' +
          '<div class="logo"><span class="logo-mark">政</span><span class="logo-text">高效办公一体化<br>工作台</span></div>' +
          '<nav class="nav">' + navHtml + '</nav>' +
          '<div class="sidebar-foot">企业内网 · 政务办公</div>' +
        '</aside>' +
        '<div class="main-wrap">' +
          '<header class="topbar">' +
            '<div class="crumb"><div id="page-title" class="page-title">工作台</div><div id="page-crumb" class="page-crumb">工作台</div></div>' +
            '<div class="topbar-right">' +
              '<div class="search-box"><input id="global-search" type="text" placeholder="全局搜索：任务 / 文档 / 会议" autocomplete="off"></div>' +
              '<button id="bell-btn" class="bell-btn" type="button" title="消息中心">' + BELL_SVG + '<span id="bell-badge" class="bell-badge"></span></button>' +
              '<div class="user-switch">' +
                '<span class="user-cell">' + C.avatar(user, 26) + ' <b>' + C.escapeHtml(user ? user.name : '') + '</b> <span class="muted">' + C.escapeHtml(roleLabel(user ? user.role : '')) + '</span></span>' +
                '<button id="logout-btn" class="btn btn-ghost btn-sm" type="button">退出登录</button>' +
              '</div>' +
            '</div>' +
          '</header>' +
          '<main id="view" class="view"></main>' +
        '</div>' +
      '</div>';

    // 绑定顶部栏事件
    document.getElementById('bell-btn').onclick = function () {
      App.router.go('notifications');
    };
    var logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.onclick = function () {
      App.auth.logout();
      location.reload();
    };
    var search = document.getElementById('global-search');
    search.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        C.performSearch(search.value.trim());
      }
    });

    C.updateBellBadge();
  };

  function roleLabel(role) {
    return { admin: '管理员', manager: '部门主管', employee: '普通员工' }[role] || role;
  }
  C.roleLabel = roleLabel;

  C.updateBellBadge = function () {
    var badge = document.getElementById('bell-badge');
    if (!badge) return;
    var n = App.store.unreadCount(App.store.getCurrentUserId());
    if (n > 0) { badge.textContent = n > 99 ? '99+' : n; badge.style.display = 'inline-block'; }
    else { badge.style.display = 'none'; }
  };

  /* ---- 登录页 ---- */
  C.renderLogin = function (root, onSuccess) {
    root = root || document.getElementById('app');
    root.innerHTML =
      '<div class="login-wrap">' +
        '<div class="login-card">' +
          '<h1>企业内网 · 高效办公一体化工作台</h1>' +
          '<p class="login-sub">请使用您的账号登录后进入工作台</p>' +
          '<div class="login-field"><label>账号</label><input id="login-account" type="text" placeholder="请输入账号" autocomplete="username"></div>' +
          '<div class="login-field"><label>密码</label><input id="login-password" type="password" placeholder="请输入密码" autocomplete="current-password"></div>' +
          '<div class="login-err" id="login-err"></div>' +
          '<button class="login-btn" id="login-btn" type="button">登 录</button>' +
          '<div class="login-hint">演示账号：张伟/zhangwei（管理员）、李娜/lina（主管）、王强/wangqiang（员工），密码均为 123456</div>' +
        '</div>' +
      '</div>';

    var acctEl = document.getElementById('login-account');
    var pwdEl = document.getElementById('login-password');
    var errEl = document.getElementById('login-err');
    var btn = document.getElementById('login-btn');

    function doLogin() {
      var acct = (acctEl.value || '').trim();
      var pwd = pwdEl.value || '';
      errEl.textContent = '';
      if (!acct || !pwd) { errEl.textContent = '请输入账号和密码'; return; }
      btn.disabled = true;
      var res = App.auth.login(acct, pwd);
      btn.disabled = false;
      if (res && res.ok) {
        if (onSuccess) onSuccess();
      } else {
        errEl.textContent = (res && res.error) || '登录失败';
      }
    }
    btn.onclick = doLogin;
    acctEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
    pwdEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
    acctEl.focus();
  };

  /* ---- 全局搜索 ---- */
  C.performSearch = function (q) {
    if (!q) { C.toast('请输入搜索关键字', 'info'); return; }
    var kw = q.toLowerCase();
    var results = [];
    App.store.all('tasks').forEach(function (t) {
      if (!App.auth.canViewTask(t)) return;
      if ((t.title + ' ' + (t.desc || '')).toLowerCase().indexOf(kw) >= 0) results.push({ type: '任务', title: t.title, route: 'tasks' });
    });
    App.store.all('docs').forEach(function (d) {
      if (!App.auth.canViewDoc(d)) return;
      if ((d.title + ' ' + (d.tags || []).join(' ')).toLowerCase().indexOf(kw) >= 0) results.push({ type: '文档', title: d.title, route: 'docs' });
    });
    App.store.all('meetings').forEach(function (m) {
      if ((m.title + ' ' + (m.agenda || '')).toLowerCase().indexOf(kw) >= 0) results.push({ type: '会议', title: m.title, route: 'meetings' });
    });
    var html;
    if (!results.length) {
      html = '<p class="muted">未找到与“' + C.escapeHtml(q) + '”相关的任务、文档或会议。</p>';
    } else {
      html = '<ul class="search-results">' + results.map(function (r) {
        return '<li data-route="' + r.route + '"><span class="sr-type">' + r.type + '</span><span class="sr-title">' + C.escapeHtml(r.title) + '</span></li>';
      }).join('') + '</ul>';
    }
    var modal = C.openModal({ title: '全局搜索结果', body: html, buttons: [{ text: '关闭', className: 'btn-ghost' }] });
    modal.body.querySelectorAll('.search-results li').forEach(function (li) {
      li.onclick = function () {
        modal.close();
        App.router.go(li.getAttribute('data-route'));
      };
    });
  };
})();
