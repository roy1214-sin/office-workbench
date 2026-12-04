/* =============================================================
 * views/ledger.js —— 台账管理（导入导出 + 筛选 + 统计仪表盘）
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  var state = { ledgerId: null, tab: 'table', search: '', filters: {}, sort: null };
  var currentContainer = null;

  function ledgers() { return App.store.all('ledgers'); }
  function currentLedger() { return App.store.find('ledgers', state.ledgerId); }
  function money(v) { return Number(v || 0).toLocaleString('zh-CN'); }

  function render(container) {
    currentContainer = container;
    var canEdit = App.auth.isManagerOrAdmin();
    var ls = ledgers();
    if (!state.ledgerId || !App.store.find('ledgers', state.ledgerId)) state.ledgerId = ls[0] ? ls[0].id : null;

    var ledgerTabs = ls.map(function (l) {
      return '<button class="pill-tab ' + (l.id === state.ledgerId ? 'active' : '') + '" data-ledger="' + l.id + '">' + C.escapeHtml(l.name) + '</button>';
    }).join('');
    if (App.auth.isAdmin()) ledgerTabs += '<button class="pill-tab pill-add" data-ledger-new="1">＋ 新建台账</button>';

    container.innerHTML =
      '<div class="view-head">' +
        '<div><h2>台账管理</h2><p class="muted">表格导入导出、多条件筛选与统计仪表盘。</p></div>' +
        '<div class="head-actions">' +
          (canEdit ? '<button class="btn btn-primary" id="lg-add-row">＋ 新增行</button>' +
            '<button class="btn" id="lg-import">导入 CSV</button>' : '') +
          '<button class="btn" id="lg-export">导出 CSV</button></div>' +
      '</div>' +
      '<div class="board-tabs" id="ledger-tabs">' + ledgerTabs + '</div>' +
      '<div class="view-tabs" id="ledger-viewtabs">' +
        '<button class="vt-tab ' + (state.tab === 'table' ? 'active' : '') + '" data-ltab="table">台账表格</button>' +
        '<button class="vt-tab ' + (state.tab === 'stats' ? 'active' : '') + '" data-ltab="stats">统计仪表盘</button>' +
      '</div>' +
      '<div id="ledger-content"></div>';

    container.querySelectorAll('[data-ledger]').forEach(function (el) {
      el.onclick = function () {
        state.ledgerId = el.getAttribute('data-ledger');
        state.search = ''; state.filters = {}; state.sort = null;
        render(container);
      };
    });
    var newLg = container.querySelector('[data-ledger-new]');
    if (newLg) newLg.onclick = openNewLedger;
    container.querySelectorAll('[data-ltab]').forEach(function (el) {
      el.onclick = function () { state.tab = el.getAttribute('data-ltab'); render(container); };
    });

    var content = document.getElementById('ledger-content');
    if (!currentLedger()) { content.innerHTML = C.emptyState('暂无台账'); return; }
    if (state.tab === 'table') paintTable(content); else paintStats(content);

    var addRowBtn = document.getElementById('lg-add-row');
    if (addRowBtn) addRowBtn.onclick = function () { openRowModal(null); };
    var importBtn = document.getElementById('lg-import');
    if (importBtn) importBtn.onclick = openImport;
    document.getElementById('lg-export').onclick = doExport;
  }

  /* ---------------- 表格视图 ---------------- */
  function applyFilters(rows, ledger) {
    var kw = state.search.toLowerCase();
    return rows.filter(function (r) {
      if (kw) {
        var hay = ledger.columns.map(function (c) { return String(r[c.key] === undefined || r[c.key] === null ? '' : r[c.key]); }).join(' ').toLowerCase();
        if (hay.indexOf(kw) < 0) return false;
      }
      for (var k in state.filters) {
        if (!Object.prototype.hasOwnProperty.call(state.filters, k)) continue;
        var fv = state.filters[k];
        if (fv && String(r[k] === undefined || r[k] === null ? '' : r[k]).toLowerCase().indexOf(String(fv).toLowerCase()) < 0) return false;
      }
      return true;
    });
  }
  function applySort(rows) {
    if (!state.sort) return rows;
    var k = state.sort.key, dir = state.sort.dir;
    return rows.slice().sort(function (a, b) {
      var va = a[k], vb = b[k];
      var na = Number(va), nb = Number(vb);
      if (va !== '' && vb !== '' && !isNaN(na) && !isNaN(nb)) return (na - nb) * dir;
      return String(va === null || va === undefined ? '' : va).localeCompare(String(vb === null || vb === undefined ? '' : vb), 'zh') * dir;
    });
  }

  function paintTable(content) {
    var ledger = currentLedger();
    var filterControls = ledger.columns.map(function (c) {
      if (c.type === 'select') {
        var cur = state.filters[c.key] || '';
        return '<select class="lf-select" data-filter="' + c.key + '"><option value="">' + C.escapeHtml(c.label) + '：全部</option>' +
          (c.options || []).map(function (o) { return '<option value="' + C.escapeHtml(o) + '"' + (cur === o ? ' selected' : '') + '>' + C.escapeHtml(o) + '</option>'; }).join('') + '</select>';
      }
      return '<input class="lf-input" data-filter="' + c.key + '" placeholder="' + C.escapeHtml(c.label) + '" value="' + C.escapeHtml(state.filters[c.key] || '') + '">';
    }).join('');

    content.innerHTML =
      '<div class="card">' +
        '<div class="ledger-toolbar">' +
          '<input id="lg-search" class="lg-search" type="text" placeholder="全局搜索..." value="' + C.escapeHtml(state.search) + '">' +
          '<div class="ledger-filters">' + filterControls + '</div>' +
          '<button class="btn btn-mini" id="lg-clear">清除筛选</button>' +
          '<span class="muted lg-count" id="lg-count"></span>' +
        '</div>' +
        '<div class="card-body no-pad table-scroll">' +
          '<table class="data-table" id="lg-table"><thead><tr>' +
            ledger.columns.map(function (c) {
              var arrow = state.sort && state.sort.key === c.key ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : '';
              return '<th class="sortable" data-sort="' + c.key + '">' + C.escapeHtml(c.label) + arrow + '</th>';
            }).join('') + '<th>操作</th>' +
          '</tr></thead><tbody id="lg-tbody"></tbody></table>' +
        '</div>' +
      '</div>';

    var search = document.getElementById('lg-search');
    search.oninput = function () { state.search = search.value; paintTbody(); };
    document.getElementById('lg-clear').onclick = function () {
      state.search = ''; state.filters = {}; state.sort = null; paintTable(content);
    };
    content.querySelectorAll('[data-filter]').forEach(function (el) {
      var key = el.getAttribute('data-filter');
      el.onchange = function () { state.filters[key] = el.value; paintTbody(); };
    });
    content.querySelectorAll('[data-sort]').forEach(function (th) {
      th.onclick = function () {
        var key = th.getAttribute('data-sort');
        if (state.sort && state.sort.key === key) state.sort.dir = -state.sort.dir;
        else state.sort = { key: key, dir: 1 };
        paintTable(content);
      };
    });
    paintTbody();
  }

  function cellDisplay(c, v) {
    if (v === undefined || v === null || v === '') return '—';
    if (c.type === 'number') return money(v);
    return C.escapeHtml(v);
  }

  function paintTbody() {
    var ledger = currentLedger();
    var tbody = document.getElementById('lg-tbody');
    if (!tbody) return;
    var canEdit = App.auth.isManagerOrAdmin();
    var all = ledger.rows;
    var rows = applySort(applyFilters(all, ledger));
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="' + (ledger.columns.length + 1) + '" class="empty-cell">无匹配数据</td></tr>';
    } else {
      tbody.innerHTML = rows.map(function (r) {
        return '<tr>' + ledger.columns.map(function (c) { return '<td>' + cellDisplay(c, r[c.key]) + '</td>'; }).join('') +
          '<td class="ops">' + (canEdit ? '<button class="btn btn-mini" data-edit="' + r.id + '">编辑</button>' +
            '<button class="btn btn-mini btn-danger-ghost" data-del="' + r.id + '">删除</button>' : '<span class="text-muted">只读</span>') + '</td></tr>';
      }).join('');
    }
    var cnt = document.getElementById('lg-count');
    if (cnt) cnt.textContent = '显示 ' + rows.length + ' / 共 ' + all.length + ' 条';

    tbody.querySelectorAll('[data-edit]').forEach(function (b) {
      b.onclick = function () {
        var row = ledger.rows.filter(function (x) { return x.id === b.getAttribute('data-edit'); })[0];
        openRowModal(row);
      };
    });
    tbody.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-del');
        C.confirm('确定删除该行数据吗？', function () {
          var lg = currentLedger();
          lg.rows = lg.rows.filter(function (x) { return x.id !== id; });
          App.store.update('ledgers', lg.id, { rows: lg.rows });
          App.store.addLog('台账管理', '删除行', lg.name, '删除一行台账数据');
          C.toast('已删除', 'success');
          paintTbody();
        });
      };
    });
  }

  function openRowModal(row) {
    if (!App.auth.isManagerOrAdmin()) { C.toast('无权限编辑台账', 'error'); return; }
    var ledger = currentLedger();
    var isEdit = !!row;
    var d = row || {};
    var fields = ledger.columns.map(function (c) {
      var v = d[c.key] === undefined ? '' : d[c.key];
      var ctrl;
      if (c.type === 'select') {
        ctrl = '<select id="row-' + c.key + '"><option value="">请选择</option>' + (c.options || []).map(function (o) {
          return '<option value="' + C.escapeHtml(o) + '"' + (v === o ? ' selected' : '') + '>' + C.escapeHtml(o) + '</option>';
        }).join('') + '</select>';
      } else if (c.type === 'number') {
        ctrl = '<input id="row-' + c.key + '" type="number" step="any" value="' + C.escapeHtml(v) + '">';
      } else if (c.type === 'date') {
        ctrl = '<input id="row-' + c.key + '" type="date" value="' + C.escapeHtml(v) + '">';
      } else {
        ctrl = '<input id="row-' + c.key + '" type="text" value="' + C.escapeHtml(v) + '">';
      }
      return '<label class="field"><span>' + C.escapeHtml(c.label) + '</span>' + ctrl + '</label>';
    }).join('');

    C.openModal({
      title: isEdit ? '编辑台账行' : '新增台账行', size: 'lg',
      body: '<div class="form-grid">' + fields + '</div>',
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '保存', className: 'btn-primary', onClick: function () {
          var lg = currentLedger();
          var obj = isEdit ? C.clone(row) : { id: App.store.uid('row') };
          lg.columns.forEach(function (c) {
            var el = document.getElementById('row-' + c.key);
            var val = el ? el.value : '';
            obj[c.key] = c.type === 'number' ? (val === '' ? '' : Number(val)) : val;
          });
          if (isEdit) {
            lg.rows = lg.rows.map(function (x) { return x.id === obj.id ? obj : x; });
          } else {
            lg.rows.push(obj);
          }
          App.store.update('ledgers', lg.id, { rows: lg.rows });
          App.store.addLog('台账管理', isEdit ? '编辑行' : '新增行', lg.name, (isEdit ? '编辑' : '新增') + '一行台账数据');
          C.toast('已保存', 'success');
          render(currentContainer);
        }
      }]
    });
  }

  /* ---------------- 导入 CSV ---------------- */
  function openImport() {
    if (!App.auth.isManagerOrAdmin()) { C.toast('无权限导入台账', 'error'); return; }
    var ledger = currentLedger();
    var body = '<p class="muted">选择本地 .csv 文件或直接粘贴 CSV 文本（首行为表头）。将追加到当前台账「' + C.escapeHtml(ledger.name) + '」。</p>' +
      '<div class="form-grid"><label class="field span2"><span>选择 CSV 文件</span><input id="csv-file" type="file" accept=".csv,text/csv"></label>' +
      '<label class="field span2"><span>CSV 内容</span><textarea id="csv-text" rows="6" placeholder="' + C.escapeHtml(ledger.columns.map(function (c) { return c.label; }).join(',')) + '"></textarea></label></div>';

    var modal = C.openModal({
      title: '导入 CSV', size: 'lg', body: body,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '导入', className: 'btn-primary', onClick: function () {
          var text = document.getElementById('csv-text').value.trim();
          if (!text) { C.toast('CSV 内容为空', 'error'); return false; }
          var rows = C.csvParse(text);
          if (rows.length < 2) { C.toast('CSV 至少包含表头与一行数据', 'error'); return false; }
          var header = rows[0].map(function (h) { return String(h).trim(); });
          var lg = currentLedger();
          var mapping = header.map(function (h) {
            for (var i = 0; i < lg.columns.length; i++) {
              if (lg.columns[i].label === h || lg.columns[i].key === h) return lg.columns[i].key;
            }
            return null;
          });
          var allMatched = mapping.every(function (m) { return m !== null; });
          var added = 0;
          rows.slice(1).forEach(function (r) {
            if (r.every(function (x) { return String(x).trim() === ''; })) return;
            var obj = { id: App.store.uid('row') };
            if (allMatched) {
              mapping.forEach(function (key, idx) { if (key) obj[key] = r[idx] !== undefined ? String(r[idx]).trim() : ''; });
            } else {
              lg.columns.forEach(function (c, idx) { obj[c.key] = r[idx] !== undefined ? String(r[idx]).trim() : ''; });
            }
            lg.columns.forEach(function (c) { if (c.type === 'number') obj[c.key] = obj[c.key] === '' ? '' : Number(obj[c.key]); });
            lg.rows.push(obj); added++;
          });
          App.store.update('ledgers', lg.id, { rows: lg.rows });
          App.store.addLog('台账管理', '导入CSV', lg.name, '导入 ' + added + ' 行数据');
          C.toast('成功导入 ' + added + ' 行', 'success');
          render(currentContainer);
        }
      }]
    });

    document.getElementById('csv-file').onchange = function (e) {
      var file = e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) { document.getElementById('csv-text').value = ev.target.result; };
      reader.onerror = function () { C.toast('文件读取失败', 'error'); };
      reader.readAsText(file, 'utf-8');
    };
  }

  function doExport() {
    var ledger = currentLedger();
    var rows = applySort(applyFilters(ledger.rows, ledger));
    var headers = ledger.columns.map(function (c) { return c.label; });
    var data = rows.map(function (r) { return ledger.columns.map(function (c) { return r[c.key] === undefined ? '' : r[c.key]; }); });
    C.downloadCSV(ledger.name + '_' + C.todayStr() + '.csv', C.toCSV(headers, data));
    App.store.addLog('台账管理', '导出CSV', ledger.name, '导出 ' + rows.length + ' 行数据');
    C.toast('已导出 ' + rows.length + ' 行', 'success');
  }

  /* ---------------- 统计仪表盘 ---------------- */
  function paintStats(content) {
    var ledger = currentLedger();
    var statusCol = ledger.columns.filter(function (c) { return c.key === 'status' || c.label.indexOf('状态') >= 0; })[0];
    var deptCol = ledger.columns.filter(function (c) { return c.key === 'dept' || c.label.indexOf('部门') >= 0; })[0];
    var budgetCol = ledger.columns.filter(function (c) { return c.key === 'budget' || c.label.indexOf('预算') >= 0; })[0];
    var usedCol = ledger.columns.filter(function (c) { return c.key === 'used' || c.label.indexOf('已用') >= 0; })[0];

    var cards = '<div class="stat-row">' +
      statCard('台账记录总数', ledger.rows.length, ledger.name, 'accent-blue');
    if (budgetCol) {
      var totalBudget = ledger.rows.reduce(function (s, r) { return s + Number(r[budgetCol.key] || 0); }, 0);
      var totalUsed = usedCol ? ledger.rows.reduce(function (s, r) { return s + Number(r[usedCol.key] || 0); }, 0) : 0;
      cards += statCard('预算合计(元)', money(totalBudget), '已用 ' + money(totalUsed), 'accent-cyan');
      cards += statCard('结余合计(元)', money(totalBudget - totalUsed), '预算执行率 ' + (totalBudget ? Math.round(totalUsed / totalBudget * 100) : 0) + '%', 'accent-green');
    } else {
      cards += statCard('涉及部门', deptCol ? uniqCount(ledger.rows, deptCol.key) : '—', '部门数量', 'accent-cyan');
    }
    if (statusCol) cards += statCard('状态种类', uniqCount(ledger.rows, statusCol.key), statusCol.label, 'accent-orange');
    cards += '</div>';

    // 状态分布
    var statusChart = '';
    if (statusCol) {
      var sm = countBy(ledger.rows, statusCol.key);
      statusChart = C.barChart(Object.keys(sm).map(function (k) { return { label: k, value: sm[k] }; }));
    }
    // 部门分布
    var deptChart = '';
    if (deptCol) {
      var dm = {};
      ledger.rows.forEach(function (r) {
        var key = r[deptCol.key] || '未分配';
        dm[key] = (dm[key] || 0) + (budgetCol ? Number(r[budgetCol.key] || 0) : 1);
      });
      deptChart = C.barChart(Object.keys(dm).map(function (k) { return { label: k, value: dm[k] }; }), budgetCol ? { valueFmt: money } : {});
    }

    content.innerHTML =
      cards +
      '<div class="grid-2">' +
        '<section class="card"><div class="card-head"><h3>' + (statusCol ? C.escapeHtml(statusCol.label) : '状态') + '分布</h3></div><div class="card-body">' + (statusChart || C.emptyState('无数据')) + '</div></section>' +
        '<section class="card"><div class="card-head"><h3>' + (deptCol ? C.escapeHtml(deptCol.label) + '分布（' + (budgetCol ? '预算金额' : '数量') + '）' : '部门分布') + '</h3></div><div class="card-body">' + (deptChart || C.emptyState('无数据')) + '</div></section>' +
      '</div>';

    function statCard(label, value, sub, cls) {
      return '<div class="stat-card ' + (cls || '') + '"><div class="stat-value">' + value + '</div><div class="stat-label">' + C.escapeHtml(label) + '</div><div class="stat-sub">' + C.escapeHtml(String(sub)) + '</div></div>';
    }
  }

  function countBy(rows, key) {
    var m = {};
    rows.forEach(function (r) { var k = r[key] || '未填写'; m[k] = (m[k] || 0) + 1; });
    return m;
  }
  function uniqCount(rows, key) {
    var set = {};
    rows.forEach(function (r) { set[r[key]] = 1; });
    return Object.keys(set).length;
  }

  /* ---------------- 新建台账（管理员） ---------------- */
  function openNewLedger() {
    if (!App.auth.isAdmin()) { C.toast('无权限', 'error'); return; }
    var sample = '项目名称:text\n负责人:text\n所属部门:text\n金额:number\n状态:select:进行中,已完成,已暂停\n开始日期:date';
    var body = '<div class="form-grid"><label class="field span2"><span>台账名称 *</span><input id="nl-name" type="text" placeholder="如：合同台账"></label>' +
      '<label class="field span2"><span>字段定义（每行一个：字段名:类型[:选项1,选项2]）</span>' +
      '<textarea id="nl-cols" rows="6">' + sample + '</textarea></label></div>' +
      '<p class="muted small">类型可选：text / number / date / select（select 需在第三段用逗号列出选项）。</p>';
    C.openModal({
      title: '新建台账', size: 'lg', body: body,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '创建', className: 'btn-primary', onClick: function () {
          var name = document.getElementById('nl-name').value.trim();
          if (!name) { C.toast('请填写台账名称', 'error'); return false; }
          var lines = document.getElementById('nl-cols').value.split('\n');
          var columns = [], i = 0;
          lines.forEach(function (line) {
            line = line.trim();
            if (!line) return;
            var parts = line.split(':');
            var label = (parts[0] || '').trim();
            var type = (parts[1] || 'text').trim();
            if (!label) return;
            var col = { key: 'c' + (i++), label: label, type: ['text', 'number', 'date', 'select'].indexOf(type) >= 0 ? type : 'text' };
            if (col.type === 'select') col.options = (parts[2] || '').split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
            columns.push(col);
          });
          if (!columns.length) { C.toast('请至少定义一个字段', 'error'); return false; }
          var lg = App.store.insert('ledgers', { name: name, type: 'custom', columns: columns, rows: [] });
          state.ledgerId = lg.id; state.tab = 'table'; state.search = ''; state.filters = {}; state.sort = null;
          App.store.addLog('台账管理', '新建台账', name, '创建台账，' + columns.length + '个字段');
          C.toast('台账已创建', 'success');
          render(currentContainer);
        }
      }]
    });
  }

  App.views.ledger = { render: render };
  App.router.register('ledger', render);
})();
