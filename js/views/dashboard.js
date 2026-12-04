/* =============================================================
 * views/dashboard.js —— 首页工作台
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  function inNextDays(v, days) {
    var d = C.toDate(v);
    if (!d) return false;
    var diff = (d.getTime() - new Date().getTime()) / 86400000;
    return diff >= -1 && diff <= days;
  }

  function statCard(label, value, sub, cls) {
    return '<div class="stat-card ' + (cls || '') + '">' +
      '<div class="stat-value">' + value + '</div>' +
      '<div class="stat-label">' + label + '</div>' +
      (sub ? '<div class="stat-sub">' + sub + '</div>' : '') +
      '</div>';
  }

  function render(container) {
    var me = App.auth.currentUser();
    var uid = me.id;
    var tasks = App.store.all('tasks').filter(App.auth.canViewTask);
    var myTasks = tasks.filter(function (t) { return t.assigneeId === uid && t.status !== 'done'; });
    var doing = tasks.filter(function (t) { return t.assigneeId === uid && t.status === 'doing'; });
    var pendingApprovals = App.store.all('approvals').filter(App.auth.isMyApproval);
    var unread = App.store.unreadCount(uid);
    var weekMeetings = App.store.all('meetings').filter(function (m) {
      return inNextDays(m.datetime, 7) && (m.organizerId === uid || (m.attendeeIds || []).indexOf(uid) >= 0);
    });
    var doneTasks = tasks.filter(function (t) { return t.assigneeId === uid && t.status === 'done'; });

    // 统计卡片
    var stats =
      '<div class="stat-row">' +
      statCard('我的待办任务', myTasks.length, '未完成任务', 'accent-blue') +
      statCard('进行中任务', doing.length, '正在推进', 'accent-cyan') +
      statCard('待我审批', pendingApprovals.length, '需及时处理', 'accent-orange') +
      statCard('未读消息', unread, '站内消息', 'accent-red') +
      statCard('本周会议', weekMeetings.length, '近期参与', 'accent-green') +
      '</div>';

    // 我的待办（高优先级置顶、逾期红色）
    var todoList = myTasks.slice().sort(function (a, b) {
      var pa = a.priority === 'high' ? 0 : (a.priority === 'medium' ? 1 : 2);
      var pb = b.priority === 'high' ? 0 : (b.priority === 'medium' ? 1 : 2);
      if (pa !== pb) return pa - pb;
      return (C.daysLeft(a.due) || 999) - (C.daysLeft(b.due) || 999);
    }).slice(0, 7);

    var todoHtml = todoList.length ? todoList.map(function (t) {
      var overdue = C.isOverdue(t);
      var dl = C.daysLeft(t.due);
      var dlText = overdue ? ('逾期 ' + Math.abs(dl) + ' 天') : ('剩余 ' + dl + ' 天');
      return '<div class="todo-item ' + (overdue ? 'is-overdue' : '') + '">' +
        '<div class="todo-main"><span class="todo-title">' + C.escapeHtml(t.title) + '</span>' +
        '<span class="todo-tags">' + C.priorityBadge(t.priority) + C.statusBadge(t.status) + '</span></div>' +
        '<div class="todo-sub">负责人：' + C.escapeHtml(C.userName(t.assigneeId)) + ' · 截止 ' + C.fmtDate(t.due) +
        ' · <span class="' + (overdue ? 'text-danger' : 'text-muted') + '">' + dlText + '</span></div>' +
        '</div>';
    }).join('') : C.emptyState('暂无待办任务，按时完成任务会很棒！');

    // 最近通知
    var recentMsgs = App.store.all('messages').filter(function (m) { return m.userId === uid; })
      .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }).slice(0, 6);
    var msgHtml = recentMsgs.length ? recentMsgs.map(function (m) {
      return '<div class="notice-item ' + (m.read ? '' : 'unread') + '">' +
        '<span class="notice-dot"></span>' +
        '<div class="notice-body"><div class="notice-title">' + C.escapeHtml(m.title) + '</div>' +
        '<div class="notice-meta">' + C.escapeHtml(m.type) + ' · ' + C.fmtDateTime(m.createdAt) + '</div></div>' +
        '</div>';
    }).join('') : C.emptyState('暂无消息');

    // 台账统计图表
    var project = App.store.all('ledgers').filter(function (l) { return l.type === 'project'; })[0];
    var asset = App.store.all('ledgers').filter(function (l) { return l.type === 'asset'; })[0];
    var projChart = '', assetChart = '';
    if (project) {
      var statusMap = {};
      project.rows.forEach(function (r) { statusMap[r.status] = (statusMap[r.status] || 0) + 1; });
      var items = Object.keys(statusMap).map(function (k) { return { label: k, value: statusMap[k] }; });
      projChart = C.barChart(items);
    }
    if (asset) {
      var catMap = {};
      asset.rows.forEach(function (r) { catMap[r.category] = (catMap[r.category] || 0) + 1; });
      var items2 = Object.keys(catMap).map(function (k) { return { label: k, value: catMap[k] }; });
      assetChart = C.barChart(items2);
    }

    container.innerHTML =
      '<div class="view-head">' +
        '<div><h2>工作台</h2><p class="muted">' + C.escapeHtml(me.name) + '，您好！这是您的工作概览（' + C.fmtDate(new Date()) + '）。</p></div>' +
        '<div class="head-actions"><button class="btn btn-primary" id="db-new-task">新建任务</button></div>' +
      '</div>' +
      stats +
      '<div class="grid-2">' +
        '<section class="card"><div class="card-head"><h3>我的待办 / 督办</h3><a class="link" id="db-all-tasks">查看全部</a></div>' +
          '<div class="card-body">' + todoHtml + '</div></section>' +
        '<section class="card"><div class="card-head"><h3>最近动态 / 通知</h3><a class="link" id="db-all-msg">消息中心</a></div>' +
          '<div class="card-body">' + msgHtml + '</div></section>' +
      '</div>' +
      '<div class="grid-2">' +
        '<section class="card"><div class="card-head"><h3>项目台账状态分布</h3></div><div class="card-body">' + (projChart || C.emptyState('暂无项目台账')) + '</div></section>' +
        '<section class="card"><div class="card-head"><h3>资产台账类别分布</h3></div><div class="card-body">' + (assetChart || C.emptyState('暂无资产台账')) + '</div></section>' +
      '</div>';

    document.getElementById('db-new-task').onclick = function () { App.router.go('tasks'); };
    document.getElementById('db-all-tasks').onclick = function () { App.router.go('tasks'); };
    document.getElementById('db-all-msg').onclick = function () { App.router.go('notifications'); };
  }

  App.views.dashboard = { render: render };
  App.router.register('dashboard', render);
})();
