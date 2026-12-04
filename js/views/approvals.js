/* =============================================================
 * views/approvals.js —— 自定义表单审批流
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  var state = { filter: 'all' };

  function visibleApprovals() {
    var me = App.auth.currentUser();
    var list = App.store.all('approvals');
    if (me.role === 'admin') return list.slice();
    if (me.role === 'manager') {
      return list.filter(function (a) {
        var ap = App.auth.userById(a.applicantId);
        return (ap && ap.dept === me.dept) || a.applicantId === me.id || (a.chain || []).some(function (n) { return n.approverId === me.id; });
      });
    }
    return list.filter(function (a) {
      return a.applicantId === me.id || (a.chain || []).some(function (n) { return n.approverId === me.id; });
    });
  }

  function currentApprover(inst) {
    if (inst.status !== '审批中') return null;
    var node = inst.chain && inst.chain[inst.currentNode];
    return node || null;
  }

  function render(container) {
    var me = App.auth.currentUser();
    var all = visibleApprovals().slice().sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    var pendingForMe = all.filter(App.auth.isMyApproval);

    var filtered = all.filter(function (a) {
      if (state.filter === 'mine') return a.applicantId === me.id;
      if (state.filter === 'all') return true;
      return a.status === state.filter;
    });

    var filterTabs = [
      { k: 'all', t: '全部' }, { k: '审批中', t: '审批中' }, { k: '已通过', t: '已通过' }, { k: '已驳回', t: '已驳回' }, { k: 'mine', t: '我发起的' }
    ].map(function (f) {
      return '<button class="vt-tab ' + (state.filter === f.k ? 'active' : '') + '" data-filter="' + f.k + '">' + f.t + '</button>';
    }).join('');

    var pendingHtml = '';
    if (App.auth.canApprove() && pendingForMe.length) {
      pendingHtml = '<div class="card pending-card"><div class="card-head"><h3>待我审批（' + pendingForMe.length + '）</h3></div><div class="card-body">' +
        pendingForMe.map(function (a) {
          return '<div class="pending-item"><div><strong>' + C.escapeHtml(a.templateName) + '</strong> · ' +
            C.escapeHtml(C.userName(a.applicantId)) + '<span class="muted"> 提交于 ' + C.fmtDateTime(a.createdAt) + '</span></div>' +
            '<div class="ops"><button class="btn btn-mini" data-view="' + a.id + '">查看</button>' +
            '<button class="btn btn-mini btn-primary" data-approve="' + a.id + '">审批</button></div></div>';
        }).join('') + '</div></div>';
    }

    var rows = filtered.map(function (a) {
      var ca = currentApprover(a);
      var mine = App.auth.isMyApproval(a);
      var ops = '<button class="btn btn-mini" data-view="' + a.id + '">查看</button>';
      if (mine) {
        ops += '<button class="btn btn-mini btn-primary" data-pass="' + a.id + '">通过</button>' +
          '<button class="btn btn-mini btn-danger-ghost" data-reject="' + a.id + '">驳回</button>';
      }
      return '<tr>' +
        '<td>#' + a.id.slice(-6) + '</td>' +
        '<td>' + C.escapeHtml(a.templateName) + '</td>' +
        '<td>' + C.escapeHtml(C.userName(a.applicantId)) + '</td>' +
        '<td>' + C.statusBadge(a.status) + '</td>' +
        '<td>' + (ca ? C.escapeHtml(C.userName(ca.approverId)) + '（' + C.escapeHtml(ca.label) + '）' : '—') + '</td>' +
        '<td>' + C.fmtDateTime(a.createdAt) + '</td>' +
        '<td class="ops">' + ops + '</td>' +
        '</tr>';
    }).join('');

    container.innerHTML =
      '<div class="view-head">' +
        '<div><h2>审批中心</h2><p class="muted">自定义表单与多级审批流转，全程留痕。</p></div>' +
        '<div class="head-actions">' +
          (App.auth.canManageTemplates() ? '<button class="btn" id="ap-design">表单设计</button>' : '') +
          '<button class="btn btn-primary" id="ap-new">＋ 发起申请</button>' +
        '</div>' +
      '</div>' +
      pendingHtml +
      '<div class="view-tabs" id="ap-filter">' + filterTabs + '</div>' +
      '<div class="card"><div class="card-head"><h3>审批列表</h3><span class="muted">共 ' + filtered.length + ' 条</span></div>' +
      '<div class="card-body no-pad"><table class="data-table"><thead><tr>' +
      '<th>单号</th><th>表单类型</th><th>申请人</th><th>状态</th><th>当前审批人</th><th>提交时间</th><th>操作</th>' +
      '</tr></thead><tbody>' + (rows || '<tr><td colspan="7" class="empty-cell">暂无审批记录</td></tr>') + '</tbody></table></div></div>';

    var designBtn = document.getElementById('ap-design');
    if (designBtn) designBtn.onclick = openDesigner;
    document.getElementById('ap-new').onclick = openApply;
    container.querySelectorAll('[data-filter]').forEach(function (b) {
      b.onclick = function () { state.filter = b.getAttribute('data-filter'); render(container); };
    });
    container.querySelectorAll('[data-view]').forEach(function (b) {
      b.onclick = function () { openDetail(App.store.find('approvals', b.getAttribute('data-view'))); };
    });
    container.querySelectorAll('[data-approve],[data-pass]').forEach(function (b) {
      b.onclick = function () { var id = b.getAttribute('data-approve') || b.getAttribute('data-pass'); doApprove(App.store.find('approvals', id), '通过'); };
    });
    container.querySelectorAll('[data-reject]').forEach(function (b) {
      b.onclick = function () { doApprove(App.store.find('approvals', b.getAttribute('data-reject')), '驳回'); };
    });
  }

  function fieldsOf(inst) {
    var tpl = App.store.find('templates', inst.templateId);
    return tpl ? tpl.fields : Object.keys(inst.values || {}).map(function (k) { return { key: k, label: k }; });
  }

  function openDetail(inst) {
    if (!inst) return;
    var fields = fieldsOf(inst);
    var valueRows = fields.map(function (f) {
      return '<tr><th>' + C.escapeHtml(f.label) + '</th><td>' + C.escapeHtml(inst.values[f.key] === undefined || inst.values[f.key] === '' ? '—' : inst.values[f.key]) + '</td></tr>';
    }).join('');
    var timeline = (inst.history || []).map(function (h) {
      var cls = h.action === '驳回' ? 'tl-reject' : (h.action === '通过' ? 'tl-pass' : 'tl-submit');
      return '<li class="tl-item ' + cls + '"><span class="tl-dot"></span>' +
        '<div class="tl-body"><div class="tl-title">' + C.escapeHtml(h.nodeLabel || '') + ' · ' + C.escapeHtml(h.action) +
        ' <span class="muted">' + C.escapeHtml(C.userName(h.approverId)) + ' · ' + C.fmtDateTime(h.at) + '</span></div>' +
        (h.comment ? '<div class="tl-comment">意见：' + C.escapeHtml(h.comment) + '</div>' : '') + '</div></li>';
    }).join('');

    var body = '<div class="form-grid"><label class="field span2"><span>表单：' + C.escapeHtml(inst.templateName) + ' · #' + inst.id.slice(-6) + '</span></label></div>' +
      '<table class="detail-table">' + valueRows + '</table>' +
      '<h4 class="sub-title">审批流转轨迹</h4>' +
      '<ul class="timeline">' + timeline + '</ul>';

    var modal = C.openModal({ title: '审批详情', size: 'lg', body: body, buttons: [{ text: '关闭', className: 'btn-ghost' }] });
    if (App.auth.isMyApproval(inst)) {
      var foot = modal.el.querySelector('.modal-foot');
      var pass = document.createElement('button');
      pass.className = 'btn btn-primary'; pass.textContent = '通过';
      pass.onclick = function () { modal.close(); doApprove(inst, '通过'); };
      var rej = document.createElement('button');
      rej.className = 'btn btn-danger-ghost'; rej.textContent = '驳回';
      rej.onclick = function () { modal.close(); doApprove(inst, '驳回'); };
      foot.insertBefore(pass, foot.firstChild);
      foot.insertBefore(rej, pass);
    }
  }

  function doApprove(inst, action) {
    if (!inst || !App.auth.isMyApproval(inst)) { C.toast('无权限或该审批不在您的节点', 'error'); return; }
    var body = '<p class="muted">审批意见（驳回时建议填写原因）：</p><textarea id="approve-comment" rows="3" style="width:100%" placeholder="请输入审批意见"></textarea>';
    C.openModal({
      title: action + '审批 · ' + inst.templateName, body: body,
      buttons: [
        { text: '取消', className: 'btn-ghost' },
        { text: action + '确认', className: action === '通过' ? 'btn-primary' : 'btn-danger', onClick: function () {
          var comment = document.getElementById('approve-comment').value.trim();
          if (action === '驳回' && !comment) { C.toast('驳回请填写审批意见', 'error'); return false; }
          var me = App.store.getCurrentUserId();
          var node = inst.chain[inst.currentNode];
          var history = (inst.history || []).slice();
          history.push({ node: inst.currentNode, nodeLabel: node.label, approverId: me, action: action, comment: comment, at: new Date().toISOString() });
          var patch = { history: history };
          if (action === '驳回') {
            patch.status = '已驳回';
            App.store.addMessage(inst.applicantId, '审批提醒', '审批结果：' + inst.templateName + '已驳回', '您的' + inst.templateName + '已被' + App.auth.userName(me) + '驳回：' + comment);
          } else {
            if (inst.currentNode < inst.chain.length - 1) {
              patch.currentNode = inst.currentNode + 1;
              var next = inst.chain[inst.currentNode + 1];
              App.store.addMessage(next.approverId, '审批提醒', '待您审批：' + inst.templateName, C.userName(inst.applicantId) + '的' + inst.templateName + '已流转至您审批。');
            } else {
              patch.status = '已通过';
              App.store.addMessage(inst.applicantId, '审批提醒', '审批结果：' + inst.templateName + '已通过', '您提交的' + inst.templateName + '已审批通过。');
            }
          }
          App.store.update('approvals', inst.id, patch);
          App.store.addLog('审批中心', '审批' + action, inst.templateName, '单号#' + inst.id.slice(-6) + '，意见：' + (comment || '无'));
          C.toast('已' + action, 'success');
          render(document.getElementById('view'));
        } }
      ]
    });
  }

  /* ---- 发起申请 ---- */
  function fieldControl(f) {
    var id = 'af-' + f.key;
    if (f.type === 'textarea') return '<textarea id="' + id + '" rows="2"></textarea>';
    if (f.type === 'number') return '<input id="' + id + '" type="number" step="any">';
    if (f.type === 'date') return '<input id="' + id + '" type="date">';
    if (f.type === 'select') {
      return '<select id="' + id + '"><option value="">请选择</option>' + (f.options || []).map(function (o) { return '<option value="' + C.escapeHtml(o) + '">' + C.escapeHtml(o) + '</option>'; }).join('') + '</select>';
    }
    return '<input id="' + id + '" type="text">';
  }

  function openApply() {
    var templates = App.store.all('templates');
    if (!templates.length) { C.toast('暂无可用表单模板', 'info'); return; }
    var tplOpts = templates.map(function (t) { return '<option value="' + t.id + '">' + C.escapeHtml(t.name) + '</option>'; }).join('');
    var body = '<div class="form-grid"><label class="field span2"><span>选择表单模板 *</span><select id="apply-tpl">' + tplOpts + '</select></label></div>' +
      '<div id="apply-fields"></div>';

    var modal = C.openModal({
      title: '发起申请', size: 'lg', body: body,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '提交申请', className: 'btn-primary', onClick: function () {
          var tpl = App.store.find('templates', document.getElementById('apply-tpl').value);
          if (!tpl) { C.toast('请选择模板', 'error'); return false; }
          var values = {}, missing = '';
          tpl.fields.forEach(function (f) {
            var el = document.getElementById('af-' + f.key);
            var v = el ? el.value.trim() : '';
            if (!v && !missing) missing = f.label;
            values[f.key] = v;
          });
          if (missing) { C.toast('请填写：' + missing, 'error'); return false; }
          var me = App.store.getCurrentUserId();
          var chain = C.clone(tpl.chain);
          var inst = App.store.insert('approvals', {
            templateId: tpl.id, templateName: tpl.name, applicantId: me, values: values,
            status: '审批中', currentNode: 0, chain: chain, createdAt: new Date().toISOString(),
            history: [{ node: 0, nodeLabel: '提交申请', approverId: me, action: '提交', comment: '', at: new Date().toISOString() }]
          });
          App.store.addLog('审批中心', '提交审批', tpl.name, '提交' + tpl.name + '，单号#' + inst.id.slice(-6));
          if (chain[0]) {
            App.store.addMessage(chain[0].approverId, '审批提醒', '待您审批：' + tpl.name, App.auth.userName(me) + '提交的' + tpl.name + '待您审批。');
          }
          C.toast('申请已提交', 'success');
          state.filter = 'mine';
          render(document.getElementById('view'));
        }
      }]
    });

    function renderFields() {
      var tpl = App.store.find('templates', document.getElementById('apply-tpl').value);
      var box = document.getElementById('apply-fields');
      if (!tpl) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="form-grid">' + tpl.fields.map(function (f) {
        return '<label class="field ' + (f.type === 'textarea' ? 'span2' : '') + '"><span>' + C.escapeHtml(f.label) + ' *</span>' + fieldControl(f) + '</label>';
      }).join('') + '</div>' +
        '<p class="muted small">审批链：' + tpl.chain.map(function (n) { return C.escapeHtml(n.label) + '(' + C.escapeHtml(C.userName(n.approverId)) + ')'; }).join(' → ') + '</p>';
    }
    document.getElementById('apply-tpl').onchange = renderFields;
    renderFields();
  }

  /* ---- 表单设计（管理员） ---- */
  function openDesigner() {
    if (!App.auth.canManageTemplates()) { C.toast('无权限', 'error'); return; }
    var wrapper = document.createElement('div');
    wrapper.innerHTML =
      '<div class="form-grid"><label class="field span2"><span>表单名称 *</span><input id="dg-name" type="text" placeholder="如：出差申请"></label></div>' +
      '<h4 class="sub-title">表单字段</h4>' +
      '<div id="dg-fields" class="designer-list"></div>' +
      '<button type="button" class="btn btn-mini" id="dg-add-field">＋ 添加字段</button>' +
      '<h4 class="sub-title">审批链</h4>' +
      '<div id="dg-chain" class="designer-list"></div>' +
      '<button type="button" class="btn btn-mini" id="dg-add-node">＋ 添加审批节点</button>';

    C.openModal({
      title: '表单设计', size: 'lg', body: wrapper,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '保存模板', className: 'btn-primary', onClick: function () {
          var name = document.getElementById('dg-name').value.trim();
          if (!name) { C.toast('请填写表单名称', 'error'); return false; }
          var fields = [], i = 0;
          document.querySelectorAll('#dg-fields .field-row').forEach(function (row) {
            var label = row.querySelector('.dg-f-label').value.trim();
            var type = row.querySelector('.dg-f-type').value;
            var optStr = row.querySelector('.dg-f-options').value.trim();
            if (!label) return;
            var f = { key: 'f' + (i++) + '_' + Date.now().toString(36).slice(-3), label: label, type: type };
            if (type === 'select') f.options = optStr.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
            fields.push(f);
          });
          if (!fields.length) { C.toast('请至少添加一个字段', 'error'); return false; }
          var chain = [];
          document.querySelectorAll('#dg-chain .node-row').forEach(function (row) {
            var label = row.querySelector('.dg-n-label').value.trim() || '审批节点';
            var approverId = row.querySelector('.dg-n-approver').value;
            if (approverId) chain.push({ label: label, approverId: approverId });
          });
          if (!chain.length) { C.toast('请至少配置一个审批节点', 'error'); return false; }
          App.store.insert('templates', { name: name, fields: fields, chain: chain });
          App.store.addLog('权限管理', '新建表单模板', name, '创建自定义表单模板，' + fields.length + '个字段/' + chain.length + '级审批');
          C.toast('表单模板已创建', 'success');
        }
      }]
    });

    function addFieldRow() {
      var row = document.createElement('div');
      row.className = 'designer-row field-row';
      row.innerHTML = '<input class="dg-f-label" placeholder="字段名称">' +
        '<select class="dg-f-type"><option value="text">文本</option><option value="textarea">多行文本</option><option value="number">数字</option><option value="date">日期</option><option value="select">下拉</option></select>' +
        '<input class="dg-f-options" placeholder="下拉选项(逗号分隔，仅下拉用)">' +
        '<button type="button" class="btn btn-mini btn-danger-ghost dg-remove">移除</button>';
      row.querySelector('.dg-remove').onclick = function () { row.parentNode.removeChild(row); };
      document.getElementById('dg-fields').appendChild(row);
    }
    function addNodeRow() {
      var row = document.createElement('div');
      row.className = 'designer-row node-row';
      row.innerHTML = '<input class="dg-n-label" placeholder="节点名称" value="审批节点">' +
        '<select class="dg-n-approver">' + C.userOptions(App.store.getCurrentUserId(), true) + '</select>' +
        '<button type="button" class="btn btn-mini btn-danger-ghost dg-remove">移除</button>';
      row.querySelector('.dg-remove').onclick = function () { row.parentNode.removeChild(row); };
      document.getElementById('dg-chain').appendChild(row);
    }
    document.getElementById('dg-add-field').onclick = addFieldRow;
    document.getElementById('dg-add-node').onclick = addNodeRow;
    addFieldRow(); addFieldRow(); addNodeRow();
  }

  App.views.approvals = { render: render };
  App.router.register('approvals', render);
})();
