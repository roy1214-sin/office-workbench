/* =============================================================
 * views/notifications.js —— 站内消息中心
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  var state = { type: '', unreadOnly: false };
  var TYPES = ['任务分配', '审批提醒', '会议提醒', '文档评论', '系统通知'];

  function typeClass(t) {
    return { '任务分配': 'mt-task', '审批提醒': 'mt-approve', '会议提醒': 'mt-meeting', '文档评论': 'mt-doc', '系统通知': 'mt-sys' }[t] || 'mt-sys';
  }

  function render(container) {
    var uid = App.store.getCurrentUserId();
    var all = App.store.all('messages').filter(function (m) { return m.userId === uid; })
      .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    var unread = all.filter(function (m) { return !m.read; }).length;
    var list = all.filter(function (m) {
      if (state.type && m.type !== state.type) return false;
      if (state.unreadOnly && m.read) return false;
      return true;
    });

    var typeTabs = '<button class="vt-tab ' + (state.type === '' ? 'active' : '') + '" data-type="">全部</button>' +
      TYPES.map(function (t) { return '<button class="vt-tab ' + (state.type === t ? 'active' : '') + '" data-type="' + t + '">' + t + '</button>'; }).join('');

    var items = list.length ? list.map(function (m) {
      return '<div class="msg-item ' + (m.read ? '' : 'unread') + '" data-id="' + m.id + '">' +
        '<div class="msg-head"><span class="msg-type ' + typeClass(m.type) + '">' + C.escapeHtml(m.type) + '</span>' +
        '<span class="msg-title">' + C.escapeHtml(m.title) + '</span>' +
        '<span class="msg-time">' + C.fmtDateTime(m.createdAt) + '</span></div>' +
        '<div class="msg-content">' + C.escapeHtml(m.content) + '</div>' +
        '<div class="msg-foot">' + (m.read ? '<span class="muted small">已读</span>' : '<button class="btn btn-mini" data-read="' + m.id + '">标记已读</button>') + '</div>' +
        '</div>';
    }).join('') : C.emptyState('暂无消息');

    container.innerHTML =
      '<div class="view-head">' +
        '<div><h2>消息中心</h2><p class="muted">站内消息通知，未读 ' + unread + ' 条。</p></div>' +
        '<div class="head-actions"><button class="btn" id="msg-read-all">全部标为已读</button></div>' +
      '</div>' +
      '<div class="view-tabs" id="msg-tabs">' + typeTabs + '</div>' +
      '<div class="msg-filterbar"><label class="chk"><input type="checkbox" id="msg-unread"' + (state.unreadOnly ? ' checked' : '') + '> 只看未读</label></div>' +
      '<div class="msg-list">' + items + '</div>';

    container.querySelectorAll('[data-type]').forEach(function (b) {
      b.onclick = function () { state.type = b.getAttribute('data-type'); render(container); };
    });
    document.getElementById('msg-unread').onchange = function (e) { state.unreadOnly = e.target.checked; render(container); };
    document.getElementById('msg-read-all').onclick = function () {
      var msgs = App.store.all('messages');
      msgs.forEach(function (m) { if (m.userId === uid) m.read = true; });
      App.store.save('messages', msgs);
      App.store.addLog('消息中心', '全部已读', '站内消息', '将全部消息标记为已读');
      C.toast('已全部标为已读', 'success');
      C.updateBellBadge();
      render(container);
    };
    container.querySelectorAll('[data-read]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var msgs = App.store.all('messages');
        msgs.forEach(function (m) { if (m.id === b.getAttribute('data-read')) m.read = true; });
        App.store.save('messages', msgs);
        C.updateBellBadge();
        render(container);
      };
    });
  }

  App.views.notifications = { render: render };
  App.router.register('notifications', render);
})();
