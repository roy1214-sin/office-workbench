/* =============================================================
 * views/meetings.js —— 会议预约 + 纪要自动生成 + 待办提取
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  function meetingStatus(m) {
    var d = C.toDate(m.datetime);
    if (!d) return '未开始';
    var start = d.getTime(), end = start + 60 * 60000, now = new Date().getTime();
    if (now < start) return '未开始';
    if (now <= end) return '进行中';
    return '已结束';
  }

  function attendeesText(m) {
    var ids = m.attendeeIds || [];
    if (!ids.length) return '—';
    return ids.map(function (id) { return C.userName(id); }).join('、');
  }

  function render(container) {
    var meetings = App.store.all('meetings').slice().sort(function (a, b) {
      return new Date(b.datetime) - new Date(a.datetime);
    });

    var rows = meetings.map(function (m) {
      var st = meetingStatus(m);
      var canManage = App.auth.isAdmin() || m.organizerId === App.store.getCurrentUserId();
      return '<tr>' +
        '<td><strong>' + C.escapeHtml(m.title) + '</strong>' + (m.minutes ? '<div class="cell-sub">已有纪要</div>' : '') + '</td>' +
        '<td>' + C.fmtDateTime(m.datetime) + '</td>' +
        '<td>' + C.escapeHtml(m.location) + '</td>' +
        '<td>' + C.escapeHtml(C.userName(m.organizerId)) + '</td>' +
        '<td>' + C.escapeHtml(attendeesText(m)) + '</td>' +
        '<td>' + C.statusBadge(st) + '</td>' +
        '<td class="ops">' +
          '<button class="btn btn-mini" data-minutes="' + m.id + '">' + (m.minutes ? '查看/编辑纪要' : '生成纪要') + '</button>' +
          '<button class="btn btn-mini" data-todo="' + m.id + '">提取待办</button>' +
          (canManage ? '<button class="btn btn-mini btn-danger-ghost" data-del="' + m.id + '">删除</button>' : '') +
        '</td>' +
        '</tr>';
    }).join('');

    container.innerHTML =
      '<div class="view-head">' +
        '<div><h2>会议管理</h2><p class="muted">会议预约、纪要自动生成与待办事项提取。</p></div>' +
        '<div class="head-actions"><button class="btn btn-primary" id="mt-new">＋ 预约会议</button></div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><h3>会议列表</h3><span class="muted">共 ' + meetings.length + ' 场</span></div>' +
      '<div class="card-body no-pad"><table class="data-table"><thead><tr>' +
      '<th>会议主题</th><th>会议时间</th><th>地点</th><th>组织人</th><th>参会人</th><th>状态</th><th>操作</th>' +
      '</tr></thead><tbody>' + (rows || '<tr><td colspan="7" class="empty-cell">暂无会议</td></tr>') + '</tbody></table></div></div>';

    document.getElementById('mt-new').onclick = openNewMeeting;
    container.querySelectorAll('[data-minutes]').forEach(function (b) {
      b.onclick = function () { openMinutes(App.store.find('meetings', b.getAttribute('data-minutes'))); };
    });
    container.querySelectorAll('[data-todo]').forEach(function (b) {
      b.onclick = function () { openExtract(App.store.find('meetings', b.getAttribute('data-todo'))); };
    });
    container.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () {
        var m = App.store.find('meetings', b.getAttribute('data-del'));
        C.confirm('确定删除会议“' + m.title + '”吗？', function () {
          App.store.remove('meetings', m.id);
          App.store.addLog('会议管理', '删除会议', m.title, '删除会议');
          C.toast('会议已删除', 'success');
          render(container);
        });
      };
    });
  }

  function openNewMeeting() {
    var users = App.store.all('users').filter(function (u) { return u.active; });
    var attHtml = users.map(function (u) {
      return '<label class="chk"><input type="checkbox" class="mt-att" value="' + u.id + '"> ' + C.escapeHtml(u.name) + '<span class="muted">（' + C.escapeHtml(u.dept) + '）</span></label>';
    }).join('');
    var body = '<div class="form-grid">' +
      '<label class="field span2"><span>会议主题 *</span><input id="mt-title" type="text" placeholder="请输入会议主题"></label>' +
      '<label class="field"><span>会议时间 *</span><input id="mt-time" type="datetime-local" value="' + C.nowLocalInput() + '"></label>' +
      '<label class="field"><span>地点 / 会议室</span><input id="mt-loc" type="text" placeholder="如：第一会议室"></label>' +
      '<div class="field span2"><span>参会人</span><div class="chk-group" id="mt-atts">' + attHtml + '</div></div>' +
      '<label class="field span2"><span>会议议程（每行一项）</span><textarea id="mt-agenda" rows="4" placeholder="1. 第一项议题&#10;2. 第二项议题"></textarea></label>' +
      '</div>';
    C.openModal({
      title: '预约会议', body: body,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '预约', className: 'btn-primary', onClick: function () {
          var title = document.getElementById('mt-title').value.trim();
          var time = document.getElementById('mt-time').value;
          if (!title) { C.toast('请填写会议主题', 'error'); return false; }
          if (!time) { C.toast('请选择会议时间', 'error'); return false; }
          var atts = [];
          document.querySelectorAll('.mt-att:checked').forEach(function (c) { atts.push(c.value); });
          var m = App.store.insert('meetings', {
            title: title, datetime: time, location: document.getElementById('mt-loc').value.trim(),
            organizerId: App.store.getCurrentUserId(), attendeeIds: atts,
            agenda: document.getElementById('mt-agenda').value.trim(), status: '', minutes: ''
          });
          App.store.addLog('会议管理', '预约会议', title, '预约会议于 ' + time);
          atts.forEach(function (uid) {
            App.store.addMessage(uid, '会议提醒', '会议提醒：' + title, '会议将于 ' + C.fmtDateTime(time) + ' 在 ' + (m.location || '（待定）') + ' 召开。');
          });
          C.toast('会议已预约', 'success');
          render(document.getElementById('view'));
        }
      }]
    });
  }

  function generateMinutesHtml(m) {
    var agendaLines = (m.agenda || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    var agendaHtml = agendaLines.map(function (l) { return '<li>' + C.escapeHtml(l.replace(/^\d+[.、)]\s*/, '')) + '</li>'; }).join('');
    if (!agendaHtml) agendaHtml = '<li>（请补充会议议程）</li>';
    // 待办：议程中带“待办”的行
    var todoLines = agendaLines.filter(function (l) { return /待办|TODO/i.test(l); });
    var todoHtml = todoLines.length
      ? todoLines.map(function (l) { return '<li>' + C.escapeHtml(l.replace(/^(待办[:：]?|TODO[:：]?)/i, '').trim()) + '</li>'; }).join('')
      : '<li>（请根据会议讨论补充待办事项）</li>';
    return '<h3>' + C.escapeHtml(m.title) + ' · 会议纪要</h3>' +
      '<p><strong>会议时间：</strong>' + C.fmtDateTime(m.datetime) + '</p>' +
      '<p><strong>会议地点：</strong>' + C.escapeHtml(m.location || '—') + '</p>' +
      '<p><strong>组织人：</strong>' + C.escapeHtml(C.userName(m.organizerId)) + '</p>' +
      '<p><strong>参会人：</strong>' + C.escapeHtml(attendeesText(m)) + '</p>' +
      '<h4>一、会议议程</h4><ol>' + agendaHtml + '</ol>' +
      '<h4>二、会议决议</h4><p>（请在此补充会议形成的决议事项）</p>' +
      '<h4>三、待办事项</h4><ul>' + todoHtml + '</ul>';
  }

  function openMinutes(m) {
    if (!m) return;
    var hasMinutes = !!m.minutes;
    var html = m.minutes || generateMinutesHtml(m);
    var body = '<div class="minutes-editor" contenteditable="true" id="minutes-content">' + html + '</div>' +
      '<div class="minutes-tip muted small">提示：纪要已按会议议程自动生成，可直接在此编辑后保存。</div>';
    var modal = C.openModal({
      title: '会议纪要 · ' + m.title, size: 'lg', body: body,
      buttons: [
        { text: '关闭', className: 'btn-ghost' },
        { text: hasMinutes ? '重新生成' : '按规则生成', className: 'btn-ghost', onClick: function () {
          document.getElementById('minutes-content').innerHTML = generateMinutesHtml(m);
          C.toast('已按规则重新生成纪要内容', 'info');
          return false;
        } },
        { text: '保存纪要', className: 'btn-primary', onClick: function () {
          var content = document.getElementById('minutes-content').innerHTML;
          App.store.update('meetings', m.id, { minutes: content });
          App.store.addLog('会议管理', '生成/保存纪要', m.title, '保存会议纪要');
          C.toast('会议纪要已保存', 'success');
          render(document.getElementById('view'));
        } }
      ]
    });
  }

  function extractCandidates(m) {
    var out = [], seen = {};
    function add(s) {
      s = String(s || '').replace(/^\s*\d+[.、)]\s*/, '').replace(/^(待办[:：]?|TODO[:：]?)/i, '').trim();
      if (s && !seen[s]) { seen[s] = true; out.push(s); }
    }
    if (m.minutes) {
      var tmp = document.createElement('div');
      tmp.innerHTML = m.minutes;
      tmp.querySelectorAll('li').forEach(function (li) { add(li.textContent); });
    }
    (m.agenda || '').split('\n').forEach(function (line) { if (line.trim()) add(line); });
    return out;
  }

  function openExtract(m) {
    if (!m) return;
    var candidates = extractCandidates(m);
    if (!candidates.length) { C.toast('该会议暂无可用议程/纪要，无法提取待办', 'info'); return; }
    var boardOpts = App.store.all('boards').map(function (b) { return '<option value="' + b.id + '">' + C.escapeHtml(b.name) + '</option>'; }).join('');
    var userOpts = C.userOptions(App.store.getCurrentUserId(), true);
    var listHtml = candidates.map(function (txt, i) {
      return '<div class="extract-row">' +
        '<label class="chk"><input type="checkbox" class="ex-chk" value="' + i + '" checked></label>' +
        '<span class="extract-text" data-i="' + i + '">' + C.escapeHtml(txt) + '</span>' +
        '<select class="ex-assignee">' + userOpts + '</select>' +
        '</div>';
    }).join('');

    var body = '<div class="form-grid"><label class="field span2"><span>推送到看板</span><select id="ex-board">' + boardOpts + '</select></label></div>' +
      '<div class="extract-list">' + listHtml + '</div>' +
      '<p class="muted small">勾选需要生成的任务，并指定负责人，确认后将写入任务看板并通知相关人。</p>';

    C.openModal({
      title: '提取待办 · ' + m.title, size: 'lg', body: body,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '推送到任务看板', className: 'btn-primary', onClick: function () {
          var boardId = document.getElementById('ex-board').value;
          var created = 0;
          document.querySelectorAll('.extract-row').forEach(function (row) {
            var chk = row.querySelector('.ex-chk');
            if (!chk.checked) return;
            var text = row.querySelector('.extract-text').textContent;
            var assigneeId = row.querySelector('.ex-assignee').value;
            var dept = (App.store.find('users', assigneeId) || {}).dept || App.auth.dept();
            var due = new Date(); due.setDate(due.getDate() + 3);
            App.store.insert('tasks', {
              title: text, desc: '由会议「' + m.title + '」提取的待办',
              boardId: boardId, assigneeId: assigneeId, creatorId: App.store.getCurrentUserId(),
              priority: 'medium', status: 'todo', start: C.todayStr(), due: C.fmtDate(due),
              progress: 0, supervised: false, dept: dept, createdAt: new Date().toISOString()
            });
            if (assigneeId !== App.store.getCurrentUserId()) {
              App.store.addMessage(assigneeId, '任务分配', '新任务：' + text, '来自会议「' + m.title + '」的待办已分配给您。');
            }
            created++;
          });
          if (!created) { C.toast('未勾选任何待办', 'error'); return false; }
          App.store.addLog('会议管理', '提取待办', m.title, '从会议提取并创建 ' + created + ' 个任务');
          C.toast('已推送 ' + created + ' 个待办到任务看板', 'success');
        }
      }]
    });
  }

  App.views.meetings = { render: render };
  App.router.register('meetings', render);
})();
