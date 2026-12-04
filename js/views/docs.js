/* =============================================================
 * views/docs.js —— 文档协同（富文本 + 版本历史 + 评论）
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});
  App.views = App.views || {};
  var C = App.components;

  var state = { selectedId: null, search: '', dept: '' };

  function visibleDocs() { return App.store.all('docs').filter(App.auth.canViewDoc); }
  function filteredDocs() {
    var kw = state.search.toLowerCase();
    return visibleDocs().filter(function (d) {
      if (state.dept && d.dept !== state.dept) return false;
      if (kw) {
        var hay = (d.title + ' ' + (d.tags || []).join(' ')).toLowerCase();
        if (hay.indexOf(kw) < 0) return false;
      }
      return true;
    });
  }
  function versionsOf(docId) {
    return App.store.all('docVersions').filter(function (v) { return v.docId === docId; })
      .sort(function (a, b) { return b.version - a.version; });
  }
  function commentsOf(docId) {
    return App.store.all('docComments').filter(function (c) { return c.docId === docId; })
      .sort(function (a, b) { return new Date(a.createdAt) - new Date(b.createdAt); });
  }

  function render(container) {
    var docs = visibleDocs();
    if (!state.selectedId || !App.store.find('docs', state.selectedId)) {
      state.selectedId = docs[0] ? docs[0].id : null;
    }
    var depts = [];
    docs.forEach(function (d) { if (depts.indexOf(d.dept) < 0) depts.push(d.dept); });
    var deptOpts = '<option value="">全部部门</option>' + depts.map(function (d) {
      return '<option value="' + C.escapeHtml(d) + '"' + (state.dept === d ? ' selected' : '') + '>' + C.escapeHtml(d) + '</option>';
    }).join('');

    container.innerHTML =
      '<div class="view-head">' +
        '<div><h2>文档协同</h2><p class="muted">在线富文本编辑、版本留存与评论批注，支持多人协作。</p></div>' +
        '<div class="head-actions"><button class="btn btn-primary" id="doc-new">＋ 新建文档</button></div>' +
      '</div>' +
      '<div class="doc-layout">' +
        '<aside class="doc-sidebar card">' +
          '<div class="doc-filter">' +
            '<input id="doc-search" type="text" placeholder="搜索文档标题/标签" value="' + C.escapeHtml(state.search) + '">' +
            '<select id="doc-dept">' + deptOpts + '</select>' +
          '</div>' +
          '<div id="doc-list" class="doc-list"></div>' +
        '</aside>' +
        '<section id="doc-editor" class="doc-editor card"></section>' +
      '</div>';

    document.getElementById('doc-new').onclick = openNewDoc;
    var search = document.getElementById('doc-search');
    search.oninput = function () { state.search = search.value; paintList(); };
    var deptSel = document.getElementById('doc-dept');
    deptSel.onchange = function () { state.dept = deptSel.value; paintList(); };

    paintList();
    paintEditor();
  }

  function paintList() {
    var list = document.getElementById('doc-list');
    if (!list) return;
    var docs = filteredDocs();
    if (!docs.length) { list.innerHTML = C.emptyState('暂无文档'); return; }
    list.innerHTML = docs.map(function (d) {
      var cm = commentsOf(d.id).length;
      var vs = versionsOf(d.id).length;
      return '<div class="doc-item ' + (d.id === state.selectedId ? 'active' : '') + '" data-id="' + d.id + '">' +
        '<div class="doc-item-title">' + C.escapeHtml(d.title) + '</div>' +
        '<div class="doc-item-meta">' + C.escapeHtml(d.dept) + ' · v' + versionsOf(d.id)[0].version +
        ' · 评论' + cm + '</div>' +
        '<div class="doc-item-tags">' + (d.tags || []).map(function (t) { return '<span class="tag tag-ghost">' + C.escapeHtml(t) + '</span>'; }).join('') + '</div>' +
        '</div>';
    }).join('');
    list.querySelectorAll('.doc-item').forEach(function (el) {
      el.onclick = function () { state.selectedId = el.getAttribute('data-id'); paintList(); paintEditor(); };
    });
  }

  function currentDoc() { return App.store.find('docs', state.selectedId); }

  function paintEditor() {
    var box = document.getElementById('doc-editor');
    if (!box) return;
    var doc = currentDoc();
    if (!doc) { box.innerHTML = C.emptyState('请在左侧选择或新建一篇文档'); return; }
    var canEdit = App.auth.canEditDoc(doc);
    var owner = App.auth.userById(doc.ownerId);
    var versions = versionsOf(doc.id);
    var comments = commentsOf(doc.id);

    var toolbar = canEdit ? (
      '<div class="editor-toolbar" id="editor-toolbar">' +
        '<select class="tb-select" data-block="1" title="段落/标题">' +
          '<option value="p">正文</option><option value="h2">标题1</option><option value="h3">标题2</option>' +
        '</select>' +
        '<button type="button" class="tb-btn" data-cmd="bold" title="加粗"><b>B</b></button>' +
        '<button type="button" class="tb-btn" data-cmd="italic" title="斜体"><i>I</i></button>' +
        '<button type="button" class="tb-btn" data-cmd="underline" title="下划线"><u>U</u></button>' +
        '<span class="tb-sep"></span>' +
        '<button type="button" class="tb-btn" data-cmd="insertUnorderedList" title="无序列表">• 列表</button>' +
        '<button type="button" class="tb-btn" data-cmd="insertOrderedList" title="有序列表">1. 列表</button>' +
        '<button type="button" class="tb-btn" data-cmd="insertHorizontalRule" title="分割线">— 分割线</button>' +
        '<span class="tb-sep"></span>' +
        '<label class="tb-color" title="文字颜色">颜色<input type="color" id="tb-color" value="#1f3a5f"></label>' +
      '</div>') : '<div class="editor-toolbar readonly-note">当前为只读视图，您无权编辑此文档。</div>';

    var commentHtml = comments.length ? comments.map(function (c) {
      var au = App.auth.userById(c.authorId);
      return '<div class="comment-item"><div class="comment-head">' + C.avatar(au, 22) +
        '<span class="comment-author">' + C.escapeHtml(au ? au.name : '未知') + '</span>' +
        '<span class="comment-time">' + C.fmtDateTime(c.createdAt) + '</span></div>' +
        '<div class="comment-text">' + C.escapeHtml(c.content) + '</div></div>';
    }).join('') : '<div class="muted small">暂无评论，欢迎添加第一条批注。</div>';

    box.innerHTML =
      '<div class="editor-head">' +
        '<input id="doc-title" class="doc-title-input" type="text" value="' + C.escapeHtml(doc.title) + '"' + (canEdit ? '' : ' readonly') + '>' +
        '<div class="editor-meta">' + C.avatar(owner, 22) + '<span>' + C.escapeHtml(owner ? owner.name : '未知') + '</span>' +
          '<span class="dot-sep">·</span><span>更新于 ' + C.fmtDateTime(doc.updatedAt) + '</span>' +
          '<span class="dot-sep">·</span><span>评论 ' + comments.length + '</span>' +
          '<span class="dot-sep">·</span><span>版本 ' + versions.length + '</span>' +
          '<span class="tag tag-ghost">' + C.escapeHtml(doc.dept) + '</span>' +
        '</div>' +
        '<div class="editor-actions">' +
          '<button class="btn btn-mini" id="doc-versions">版本历史</button>' +
          (canEdit ? '<button class="btn btn-primary btn-mini" id="doc-save">保存版本</button>' : '') +
        '</div>' +
      '</div>' +
      toolbar +
      '<div id="doc-content" class="doc-content" contenteditable="' + (canEdit ? 'true' : 'false') + '">' + (doc.content || '') + '</div>' +
      '<div class="comment-panel">' +
        '<div class="comment-panel-head"><h4>评论 / 批注（' + comments.length + '）</h4></div>' +
        '<div class="comment-list">' + commentHtml + '</div>' +
        '<div class="comment-add">' +
          '<textarea id="comment-input" rows="2" placeholder="添加评论或批注……"></textarea>' +
          '<button class="btn btn-primary btn-mini" id="comment-submit">发表评论</button>' +
        '</div>' +
      '</div>';

    bindEditor(doc, canEdit);
  }

  function bindEditor(doc, canEdit) {
    var toolbar = document.getElementById('editor-toolbar');
    var content = document.getElementById('doc-content');
    if (toolbar && canEdit) {
      toolbar.querySelectorAll('[data-cmd]').forEach(function (b) {
        b.onmousedown = function (e) { e.preventDefault(); };
        b.onclick = function () {
          content.focus();
          try { document.execCommand(b.getAttribute('data-cmd'), false, null); } catch (e) { console.error(e); }
        };
      });
      var blockSel = toolbar.querySelector('[data-block]');
      blockSel.onchange = function () {
        content.focus();
        try { document.execCommand('formatBlock', false, blockSel.value); } catch (e) { console.error(e); }
      };
      var color = document.getElementById('tb-color');
      color.oninput = function () {
        content.focus();
        try { document.execCommand('foreColor', false, color.value); } catch (e) { console.error(e); }
      };
    }
    var saveBtn = document.getElementById('doc-save');
    if (saveBtn) saveBtn.onclick = function () { saveDoc(doc); };
    document.getElementById('doc-versions').onclick = function () { openVersions(doc, canEdit); };
    document.getElementById('comment-submit').onclick = function () { addComment(doc); };
  }

  function saveDoc(doc) {
    if (!App.auth.canEditDoc(doc)) { C.toast('无权限', 'error'); return; }
    var content = document.getElementById('doc-content').innerHTML;
    var title = document.getElementById('doc-title').value.trim();
    if (!title) { C.toast('文档标题不能为空', 'error'); return; }
    var versions = versionsOf(doc.id);
    var nextV = (versions[0] ? versions[0].version : 0) + 1;
    App.store.update('docs', doc.id, { title: title, content: content, updatedAt: new Date().toISOString() });
    App.store.insert('docVersions', {
      docId: doc.id, version: nextV, editorId: App.store.getCurrentUserId(), content: content, createdAt: new Date().toISOString()
    });
    App.store.addLog('文档协同', '保存版本', title, '保存文档并生成版本 v' + nextV);
    if (doc.ownerId !== App.store.getCurrentUserId()) {
      App.store.addMessage(doc.ownerId, '文档评论', '文档更新：' + title, App.auth.userName(App.store.getCurrentUserId()) + ' 更新了文档《' + title + '》并保存为 v' + nextV + '。');
    }
    C.toast('已保存并生成版本 v' + nextV, 'success');
    paintList();
    paintEditor();
  }

  function openVersions(doc, canEdit) {
    var versions = versionsOf(doc.id);
    var body = '<div class="version-list">' + versions.map(function (v) {
      var eu = App.auth.userById(v.editorId);
      return '<div class="version-item">' +
        '<div class="version-info"><span class="version-no">v' + v.version + '</span>' +
        '<span class="version-meta">' + C.escapeHtml(eu ? eu.name : '未知') + ' · ' + C.fmtDateTime(v.createdAt) + '</span></div>' +
        '<div class="version-actions">' +
          '<button class="btn btn-mini" data-preview="' + v.id + '">预览</button>' +
          (canEdit ? '<button class="btn btn-mini btn-primary" data-rollback="' + v.id + '">回滚</button>' : '') +
        '</div></div>';
    }).join('') + '</div>';

    var modal = C.openModal({ title: '版本历史 · ' + doc.title, size: 'lg', body: body, buttons: [{ text: '关闭', className: 'btn-ghost' }] });
    modal.body.querySelectorAll('[data-preview]').forEach(function (b) {
      b.onclick = function () {
        var v = App.store.find('docVersions', b.getAttribute('data-preview'));
        C.openModal({ title: '版本 v' + v.version + ' 预览', size: 'lg', body: '<div class="doc-content preview-content">' + v.content + '</div>', buttons: [{ text: '关闭', className: 'btn-ghost' }] });
      };
    });
    modal.body.querySelectorAll('[data-rollback]').forEach(function (b) {
      b.onclick = function () {
        var v = App.store.find('docVersions', b.getAttribute('data-rollback'));
        C.confirm('确定回滚到版本 v' + v.version + ' 吗？当前内容将以新版本形式保留。', function () {
          var versions2 = versionsOf(doc.id);
          var nextV = (versions2[0] ? versions2[0].version : 0) + 1;
          App.store.update('docs', doc.id, { content: v.content, updatedAt: new Date().toISOString() });
          App.store.insert('docVersions', { docId: doc.id, version: nextV, editorId: App.store.getCurrentUserId(), content: v.content, createdAt: new Date().toISOString() });
          App.store.addLog('文档协同', '回滚版本', doc.title, '回滚到 v' + v.version + '（生成 v' + nextV + '）');
          C.toast('已回滚到 v' + v.version, 'success');
          modal.close();
          paintList(); paintEditor();
        });
      };
    });
  }

  function addComment(doc) {
    var ta = document.getElementById('comment-input');
    var text = ta.value.trim();
    if (!text) { C.toast('请输入评论内容', 'error'); return; }
    App.store.insert('docComments', {
      docId: doc.id, authorId: App.store.getCurrentUserId(), content: text, createdAt: new Date().toISOString()
    });
    App.store.addLog('文档协同', '添加评论', doc.title, text.slice(0, 50));
    if (doc.ownerId !== App.store.getCurrentUserId()) {
      App.store.addMessage(doc.ownerId, '文档评论', '文档被评论：' + doc.title, App.auth.userName(App.store.getCurrentUserId()) + ' 评论了您的文档：“' + text.slice(0, 40) + '”。');
    }
    C.toast('评论已发表', 'success');
    paintList(); paintEditor();
  }

  function openNewDoc() {
    var depts = [];
    App.store.all('users').forEach(function (u) { if (depts.indexOf(u.dept) < 0) depts.push(u.dept); });
    var body = '<div class="form-grid">' +
      '<label class="field span2"><span>文档标题 *</span><input id="nd-title" type="text" placeholder="请输入文档标题"></label>' +
      '<label class="field"><span>所属部门</span><select id="nd-dept">' + depts.map(function (d) { return '<option value="' + C.escapeHtml(d) + '"' + (d === App.auth.dept() ? ' selected' : '') + '>' + C.escapeHtml(d) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>标签（逗号分隔）</span><input id="nd-tags" type="text" placeholder="如：方案,重点"></label>' +
      '</div>';
    C.openModal({
      title: '新建文档', body: body,
      buttons: [{ text: '取消', className: 'btn-ghost' }, {
        text: '创建', className: 'btn-primary', onClick: function () {
          var title = document.getElementById('nd-title').value.trim();
          if (!title) { C.toast('请填写文档标题', 'error'); return false; }
          var tags = document.getElementById('nd-tags').value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
          var content = '<h2>' + C.escapeHtml(title) + '</h2><p>请在此编辑文档内容……</p>';
          var doc = App.store.insert('docs', {
            title: title, dept: document.getElementById('nd-dept').value, tags: tags,
            ownerId: App.store.getCurrentUserId(), content: content, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
          });
          App.store.insert('docVersions', { docId: doc.id, version: 1, editorId: App.store.getCurrentUserId(), content: content, createdAt: new Date().toISOString() });
          App.store.addLog('文档协同', '新建文档', title, '创建文档');
          state.selectedId = doc.id; state.search = ''; state.dept = '';
          C.toast('文档已创建', 'success');
          render(document.getElementById('view'));
        }
      }]
    });
  }

  App.views.docs = { render: render };
  App.router.register('docs', render);
})();
