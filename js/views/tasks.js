/* =============================================================
 * views/tasks.js —— 任务管理（看板 / 甘特图 / 督办清单）
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  var COLUMNS = [
    { key: 'todo', label: '待办' },
    { key: 'doing', label: '进行中' },
    { key: 'review', label: '待审核' },
    { key: 'done', label: '已完成' }
  ];
  var PRIORITY = [{ k: 'high', t: '高' }, { k: 'medium', t: '中' }, { k: 'low', t: '低' }];

  var state = { boardId: null, tab: 'board' };
  var currentContainer = null;

  function boards() { return App.store.all('boards'); }
  function boardName(id) { var b = App.store.find('boards', id); return b ? b.name : '未分组'; }
  function visibleTasks() { return App.store.all('tasks').filter(App.auth.canViewTask); }

  function refresh() { if (currentContainer) render(currentContainer); }

  function statusOptions(sel) {
    return COLUMNS.map(function (c) { return '<option value="' + c.key + '"' + (c.key === sel ? ' selected' : '') + '>' + c.label + '</option>'; }).join('');
  }
  function priorityOptions(sel) {
    return PRIORITY.map(function (p) { return '<option value="' + p.k + '"' + (p.k === sel ? ' selected' : '') + '>' + p.t + '</option>'; }).join('');
  }
  function boardOptions(sel) {
    return boards().map(function (b) { return '<option value="' + b.id + '"' + (b.id === sel ? ' selected' : '') + '>' + C.escapeHtml(b.name) + '</option>'; }).join('');
  }

  /* ---------------- 主渲染 ---------------- */
  function render(container) {
    currentContainer = container;
    var bs = boards();
    if (!state.boardId || !App.store.find('boards', state.boardId)) state.boardId = bs[0] ? bs[0].id : null;

    var boardTabs = bs.map(function (b) {
      return '<button class="pill-tab ' + (b.id === state.boardId ? 'active' : '') + '" data-board="' + b.id + '">' + C.escapeHtml(b.name) + '</button>';
    }).join('');
    if (App.auth.isManagerOrAdmin()) {
      boardTabs += '<button class="pill-tab pill-add" data-board-new="1">＋ 新建看板</button>';
    }

    container.innerHTML =
      '<div class="view-head">' +
        '<div><h2>任务管理</h2><p class="muted">多看板任务协同、甘特图排期与高优先级督办。</p></div>' +
        '<div class="head-actions">' +
          '<button class="btn btn-primary" id="task-new">＋ 新建任务</button>' +
        '</div>' +
      '</div>' +
      '<div class="board-tabs" id="board-tabs">' + boardTabs + '</div>' +
      '<div class="view-tabs" id="view-tabs">' +
        '<button class="vt-tab ' + (state.tab === 'board' ? 'active' : '') + '" data-tab="board">看板</button>' +
        '<button class="vt-tab ' + (state.tab === 'gantt' ? 'active' : '') + '" data-tab="gantt">甘特图</button>' +
        '<button class="vt-tab ' + (state.tab === 'supervise' ? 'active' : '') + '" data-tab="supervise">督办清单</button>' +
      '</div>' +
      '<div id="task-content"></div>';

    var content = document.getElementById('task-content');
    if (state.tab === 'board') paintBoard(content);
    else if (state.tab === 'gantt') paintGantt(content);
    else paintSupervise(content);

    bindCommon(container);
  }

  function bindCommon(container) {
    container.querySelectorAll('[data-board]').forEach(function (el) {
      el.onclick = function () { state.boardId = el.getAttribute('data-board'); refresh(); };
    });
    var addBoard = container.querySelector('[data-board-new]');
    if (addBoard) addBoard.onclick = openBoardModal;
    container.querySelectorAll('[data-tab]').forEach(function (el) {
      el.onclick = function () { state.tab = el.getAttribute('data-tab'); refresh(); };
    });
    var newBtn = document.getElementById('task-new');
    if (newBtn) newBtn.onclick = function () { openTaskModal(null, { boardId: state.boardId }); };
  }

  /* ---------------- 看板视图 ---------------- */
  function paintBoard(content) {
    var tasks = visibleTasks().filter(function (t) { return t.boardId === state.boardId; });
    var html = '<div class="kanban">';
    COLUMNS.forEach(function (col) {
      var list = tasks.filter(function (t) { return t.status === col.key; });
      html += '<div class="kanban-col">' +
        '<div class="kanban-col-head"><span>' + col.label + '</span><span class="count">' + list.length + '</span>' +
        '<button class="mini-add" data-add="' + col.key + '" title="在该列新建">＋</button></div>' +
        '<div class="kanban-list">';
      if (!list.length) html += '<div class="kanban-empty">暂无任务</div>';
      list.forEach(function (t) { html += taskCard(t); });
      html += '</div></div>';
    });
    html += '</div>';
    content.innerHTML = html;

    content.querySelectorAll('[data-add]').forEach(function (b) {
      b.onclick = function () { openTaskModal(null, { boardId: state.boardId, status: b.getAttribute('data-add') }); };
    });
    // 状态变更
    content.querySelectorAll('.task-status-select').forEach(function (sel) {
      sel.onchange = function () {
        var id = sel.getAttribute('data-id');
        var t = App.store.find('tasks', id);
        if (!t) return;
        if (!App.auth.canEditTask(t)) { C.toast('无权限', 'error'); refresh(); return; }
        var patch = { status: sel.value };
        if (sel.value === 'done') patch.progress = 100;
        App.store.update('tasks', id, patch);
        App.store.addLog('任务管理', '更新状态', t.title, '状态调整为 ' + sel.value);
        C.toast('任务状态已更新', 'success');
        refresh();
      };
    });
    bindCardActions(content);
  }

  function taskCard(t) {
    var overdue = C.isOverdue(t);
    var dl = C.daysLeft(t.due);
    var dlText = t.status === 'done' ? '已完成' : (overdue ? ('逾期 ' + Math.abs(dl) + ' 天') : ('剩余 ' + dl + ' 天'));
    var editable = App.auth.canEditTask(t);
    return '<div class="task-card ' + (overdue ? 'card-overdue' : '') + '" data-id="' + t.id + '">' +
      '<div class="task-title">' + C.escapeHtml(t.title) + '</div>' +
      '<div class="task-tags">' + C.priorityBadge(t.priority) + '<span class="tag tag-ghost">' + C.escapeHtml(boardName(t.boardId)) + '</span></div>' +
      '<div class="task-line">负责人：' + C.escapeHtml(C.userName(t.assigneeId)) + '</div>' +
      '<div class="task-line">截止：' + C.fmtDate(t.due) + ' · <span class="' + (overdue ? 'text-danger' : 'text-muted') + '">' + dlText + '</span></div>' +
      '<div class="task-line">' + C.progressBar(t.progress) + '</div>' +
      (editable ?
        '<div class="task-actions">' +
          '<select class="task-status-select" data-id="' + t.id + '">' + statusOptions(t.status) + '</select>' +
          '<button class="btn btn-mini" data-act="edit" data-id="' + t.id + '">编辑</button>' +
          '<button class="btn btn-mini btn-danger-ghost" data-act="del" data-id="' + t.id + '">删除</button>' +
        '</div>' : '<div class="task-actions"><span class="text-muted">只读</span></div>') +
      '</div>';
  }

  function bindCardActions(content) {
    content.querySelectorAll('[data-act="edit"]').forEach(function (b) {
      b.onclick = function () { openTaskModal(App.store.find('tasks', b.getAttribute('data-id'))); };
    });
    content.querySelectorAll('[data-act="del"]').forEach(function (b) {
      b.onclick = function () {
        var t = App.store.find('tasks', b.getAttribute('data-id'));
        if (!t) return;
        if (!App.auth.canEditTask(t)) { C.toast('无权限', 'error'); return; }
        C.confirm('确定删除任务“' + t.title + '”吗？删除后不可恢复。', function () {
          App.store.remove('tasks', t.id);
          App.store.addLog('任务管理', '删除任务', t.title, '删除任务');
          C.toast('任务已删除', 'success');
          refresh();
        });
      };
    });
  }

  /* ---------------- 甘特图视图 ---------------- */
  function dayMs(v) {
    var d = C.toDate(v);
    if (!d) return null;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  function paintGantt(content) {
    var DAY = 86400000;
    var todayDay = dayMs(new Date());
    var tasks = visibleTasks().filter(function (t) { return t.boardId === state.boardId; });
    if (!tasks.length) { content.innerHTML = C.emptyState('当前看板暂无任务'); return; }

    var rows = tasks.map(function (t) {
      var s = dayMs(t.start) || dayMs(t.createdAt) || todayDay;
      var e = dayMs(t.due) || (s + 3 * DAY);
      if (e < s) { var tmp = s; s = e; e = tmp; }
      return { task: t, s: s, e: e };
    });
    var min = todayDay, max = todayDay;
    rows.forEach(function (r) { if (r.s < min) min = r.s; if (r.e > max) max = r.e; });
    min -= 2 * DAY; max += 2 * DAY;
    var total = Math.max(DAY, max - min);

    // 周刻度
    var ticks = '';
    for (var d = min; d <= max; d += 7 * DAY) {
      var pct = ((d - min) / total) * 100;
      ticks += '<span class="gantt-tick" style="left:' + pct + '%">' + C.fmtDate(new Date(d)) + '</span>';
    }
    var todayPct = ((todayDay - min) / total) * 100;

    var body = '';
    rows.forEach(function (r) {
      var left = ((r.s - min) / total) * 100;
      var width = Math.max(2.5, ((r.e - r.s) / total) * 100);
      var cls = 'gbar-' + (r.task.priority || 'medium');
      var tip = r.task.title + '（' + C.fmtDate(new Date(r.s)) + ' ~ ' + C.fmtDate(new Date(r.e)) + '）';
      body += '<div class="gantt-row">' +
        '<div class="gantt-label" title="' + C.escapeHtml(r.task.title) + '">' + C.escapeHtml(r.task.title) + '</div>' +
        '<div class="gantt-track">' +
          '<span class="gantt-today" style="left:' + todayPct + '%" title="今天"></span>' +
          '<span class="gantt-bar ' + cls + '" style="left:' + left + '%;width:' + width + '%" title="' + C.escapeHtml(tip) + '"><em>' + C.escapeHtml(C.userName(r.task.assigneeId)) + '</em></span>' +
        '</div></div>';
    });

    content.innerHTML =
      '<div class="gantt-legend"><span class="lg lg-high">高优先级</span><span class="lg lg-medium">中优先级</span><span class="lg lg-low">低优先级</span><span class="lg lg-today">今天</span></div>' +
      '<div class="gantt">' +
        '<div class="gantt-row gantt-header"><div class="gantt-label">任务</div><div class="gantt-track">' + ticks + '</div></div>' +
        body +
      '</div>';
  }

  /* ---------------- 督办清单 ---------------- */
  function paintSupervise(content) {
    var tasks = visibleTasks().filter(function (t) {
      return t.status !== 'done' && (t.priority === 'high' || C.isOverdue(t));
    }).sort(function (a, b) {
      var ao = C.isOverdue(a) ? 1 : 0, bo = C.isOverdue(b) ? 1 : 0;
      if (ao !== bo) return bo - ao;
      return (C.daysLeft(a.due) || 999) - (C.daysLeft(b.due) || 999);
    });

    var rows = tasks.map(function (t) {
      var overdue = C.isOverdue(t);
      var dl = C.daysLeft(t.due);
      var dlText = overdue ? ('逾期 ' + Math.abs(dl) + ' 天') : ('剩余 ' + dl + ' 天');
      var sup = t.supervised ? '<span class="tag st-done">已督办</span>' : '<span class="tag st-review">待督办</span>';
      return '<tr>' +
        '<td>' + C.escapeHtml(t.title) + '<div class="cell-sub">' + C.escapeHtml(boardName(t.boardId)) + '</div></td>' +
        '<td>' + C.escapeHtml(C.userName(t.assigneeId)) + '</td>' +
        '<td>' + C.fmtDate(t.due) + '</td>' +
        '<td class="' + (overdue ? 'text-danger' : '') + '">' + dlText + '</td>' +
        '<td>' + C.progressBar(t.progress) + '</td>' +
        '<td>' + C.priorityBadge(t.priority) + '</td>' +
        '<td>' + sup + '</td>' +
        '<td>' + (App.auth.canEditTask(t) ?
          '<button class="btn btn-mini" data-sup="' + t.id + '">' + (t.supervised ? '取消督办' : '标记已督办') + '</button>' : '') + '</td>' +
        '</tr>';
    }).join('');

    content.innerHTML =
      '<div class="card"><div class="card-head"><h3>高优先级 / 逾期任务督办清单</h3><span class="muted">共 ' + tasks.length + ' 项</span></div>' +
      '<div class="card-body no-pad">' +
      '<table class="data-table"><thead><tr><th>任务</th><th>负责人</th><th>截止日期</th><th>剩余天数</th><th>进度</th><th>优先级</th><th>督办状态</th><th>操作</th></tr></thead>' +
      '<tbody>' + (rows || '<tr><td colspan="8" class="empty-cell">暂无需要督办的任务</td></tr>') + '</tbody></table>' +
      '</div></div>';

    content.querySelectorAll('[data-sup]').forEach(function (b) {
      b.onclick = function () {
        var t = App.store.find('tasks', b.getAttribute('data-sup'));
        if (!t) return;
        App.store.update('tasks', t.id, { supervised: !t.supervised });
        App.store.addLog('任务管理', t.supervised ? '取消督办' : '标记督办', t.title, '督办状态更新');
        C.toast(t.supervised ? '已取消督办标记' : '已标记为督办', 'success');
        refresh();
      };
    });
  }

  /* ---------------- 新建/编辑任务 ---------------- */
  function openTaskModal(task, defaults) {
    defaults = defaults || {};
    var isEdit = !!task;
    var d = task || {
      title: '', desc: '', boardId: defaults.boardId || state.boardId, assigneeId: App.store.getCurrentUserId(),
      priority: 'medium', status: defaults.status || 'todo', start: C.todayStr(), due: C.todayStr(), progress: 0
    };
    var body =
      '<div class="form-grid">' +
        '<label class="field span2"><span>任务标题 *</span><input id="f-title" type="text" value="' + C.escapeHtml(d.title) + '" placeholder="请输入任务标题"></label>' +
        '<label class="field span2"><span>任务描述</span><textarea id="f-desc" rows="2" placeholder="选填">' + C.escapeHtml(d.desc || '') + '</textarea></label>' +
        '<label class="field"><span>所属看板</span><select id="f-board">' + boardOptions(d.boardId) + '</select></label>' +
        '<label class="field"><span>负责人</span><select id="f-assignee">' + C.userOptions(d.assigneeId, true) + '</select></label>' +
        '<label class="field"><span>优先级</span><select id="f-priority">' + priorityOptions(d.priority) + '</select></label>' +
        '<label class="field"><span>状态</span><select id="f-status">' + statusOptions(d.status) + '</select></label>' +
        '<label class="field"><span>开始日期</span><input id="f-start" type="date" value="' + (d.start || '') + '"></label>' +
        '<label class="field"><span>截止日期</span><input id="f-due" type="date" value="' + (d.due || '') + '"></label>' +
        '<label class="field"><span>进度(%)</span><input id="f-progress" type="number" min="0" max="100" value="' + (d.progress || 0) + '"></label>' +
      '</div>';

    C.openModal({
      title: isEdit ? '编辑任务' : '新建任务',
      body: body,
      buttons: [
        { text: '取消', className: 'btn-ghost' },
        {
          text: '保存', className: 'btn-primary', onClick: function () {
            var title = document.getElementById('f-title').value.trim();
            if (!title) { C.toast('请填写任务标题', 'error'); return false; }
            var boardId = document.getElementById('f-board').value;
            var assigneeId = document.getElementById('f-assignee').value;
            var dept = (App.store.find('users', assigneeId) || {}).dept || App.auth.dept();
            var payload = {
              title: title,
              desc: document.getElementById('f-desc').value.trim(),
              boardId: boardId,
              assigneeId: assigneeId,
              priority: document.getElementById('f-priority').value,
              status: document.getElementById('f-status').value,
              start: document.getElementById('f-start').value,
              due: document.getElementById('f-due').value,
              progress: Math.max(0, Math.min(100, Number(document.getElementById('f-progress').value) || 0)),
              dept: dept
            };
            if (isEdit) {
              if (!App.auth.canEditTask(task)) { C.toast('无权限', 'error'); return false; }
              App.store.update('tasks', task.id, payload);
              App.store.addLog('任务管理', '编辑任务', title, '修改任务信息');
              C.toast('任务已更新', 'success');
            } else {
              payload.creatorId = App.store.getCurrentUserId();
              payload.createdAt = new Date().toISOString();
              payload.supervised = false;
              var created = App.store.insert('tasks', payload);
              App.store.addLog('任务管理', '新建任务', title, '在看板中新建任务并指派给' + C.userName(assigneeId));
              if (assigneeId !== payload.creatorId) {
                App.store.addMessage(assigneeId, '任务分配', '新任务：' + title, C.userName(payload.creatorId) + ' 将任务“' + title + '”分配给您，截止日期 ' + (payload.due || '未设置') + '。');
              }
              C.toast('任务已创建', 'success');
            }
            refresh();
          }
        }
      ]
    });
  }

  /* ---------------- 新建看板 ---------------- */
  function openBoardModal() {
    if (!App.auth.isManagerOrAdmin()) { C.toast('无权限', 'error'); return; }
    var body = '<div class="form-grid"><label class="field span2"><span>看板名称 *</span><input id="b-name" type="text" placeholder="请输入看板名称"></label>' +
      '<label class="field span2"><span>所属部门</span><input id="b-dept" type="text" value="' + C.escapeHtml(App.auth.dept()) + '"></label></div>';
    C.openModal({
      title: '新建看板', body: body,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '创建', className: 'btn-primary', onClick: function () {
          var name = document.getElementById('b-name').value.trim();
          if (!name) { C.toast('请填写看板名称', 'error'); return false; }
          var b = App.store.insert('boards', { name: name, dept: document.getElementById('b-dept').value.trim() });
          state.boardId = b.id;
          App.store.addLog('任务管理', '新建看板', name, '创建任务看板');
          C.toast('看板已创建', 'success');
          refresh();
        }
      }]
    });
  }

  App.views.tasks = { render: render };
  App.router.register('tasks', render);
})();
