/* =============================================================
 * store.js —— 数据层
 * 职责：localStorage 读写、集合 CRUD、生成 id、演示数据 seed、
 *       操作日志与站内消息写入工具。
 * 所有数据挂在 window.App.store 上，供其他模块调用。
 * ============================================================= */
(function () {
  'use strict';

  var App = (window.App = window.App || {});
  var PREFIX = 'officework_';
  var API_BASE = '';
  var _bootLoaded = false;
  var _syncTimer = null;

  /* ---------- 基础工具 ---------- */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      console.error('[store] 读取失败', key, e);
      return fallback;
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      scheduleSync();
      return true;
    } catch (e) {
      console.error('[store] 写入失败', key, e);
      return false;
    }
  }

  /* ---------- 后端同步（后端不可用时自动降级为纯 localStorage） ---------- */
  // 收集 localStorage 中所有 PREFIX 开头的键，返回 {短key: 解析后的值}
  function snapshot() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(PREFIX) === 0) {
          var shortKey = k.slice(PREFIX.length);
          try {
            out[shortKey] = JSON.parse(localStorage.getItem(k));
          } catch (e) {
            out[shortKey] = localStorage.getItem(k);
          }
        }
      }
    } catch (e) {
      console.warn('[store] snapshot 失败', e);
    }
    return out;
  }

  // 把整份状态 PUT 回后端；失败仅记录，不阻塞界面
  function pushState() {
    try {
      var body = JSON.stringify(snapshot());
      fetch(API_BASE + '/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: body
      }).catch(function (err) {
        console.error('[store] 同步到后端失败', err);
      });
    } catch (e) {
      console.error('[store] 同步到后端失败', e);
    }
  }

  // 防抖 ~250ms 触发同步，仅在启动加载完成后生效
  function scheduleSync() {
    if (_bootLoaded !== true) return;
    if (_syncTimer) clearTimeout(_syncTimer);
    _syncTimer = setTimeout(function () {
      _syncTimer = null;
      pushState();
    }, 250);
  }

  // 启动时用同步 XHR 从后端加载状态；成功返回 true，否则 false
  function loadFromBackend() {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', API_BASE + '/api/state', false);
      xhr.send(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        var text = xhr.responseText || '';
        var obj = text ? JSON.parse(text) : null;
        if (obj && typeof obj === 'object' && Object.keys(obj).length > 0) {
          // 先删除本地所有 PREFIX 键
          var toDelete = [];
          for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (k && k.indexOf(PREFIX) === 0) toDelete.push(k);
          }
          toDelete.forEach(function (k) { localStorage.removeItem(k); });
          // 再逐键写回 localStorage（直接写，避免触发同步）
          Object.keys(obj).forEach(function (key) {
            try {
              localStorage.setItem(PREFIX + key, JSON.stringify(obj[key]));
            } catch (e) { /* 忽略单键写入异常 */ }
          });
          return true;
        }
      }
    } catch (e) {
      console.warn('[store] 从后端加载失败，降级为浏览器本地存储', e);
    }
    return false;
  }

  /* ---------- 集合访问 ---------- */
  var COLLECTIONS = [
    'users', 'boards', 'tasks', 'docs', 'docVersions', 'docComments',
    'meetings', 'templates', 'approvals', 'ledgers', 'messages', 'logs'
  ];

  function all(name) {
    return read(name, []);
  }
  function save(name, arr) {
    return write(name, arr);
  }
  function insert(name, obj) {
    var arr = all(name);
    if (!obj.id) obj.id = uid(name.slice(0, -1).replace(/s$/, ''));
    arr.push(obj);
    save(name, arr);
    return obj;
  }
  function update(name, id, patch) {
    var arr = all(name);
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === id) {
        for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) arr[i][k] = patch[k];
        save(name, arr);
        return arr[i];
      }
    }
    return null;
  }
  function remove(name, id) {
    var arr = all(name);
    var next = arr.filter(function (x) { return x.id !== id; });
    save(name, next);
    return next.length !== arr.length;
  }
  function find(name, id) {
    var arr = all(name);
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }

  /* ---------- 当前登录用户 ---------- */
  function getCurrentUserId() {
    return read('currentUserId', 'u_zhangwei');
  }
  function setCurrentUserId(id) {
    write('currentUserId', id);
  }

  /* ---------- 操作日志 ---------- */
  function addLog(module, action, target, detail) {
    var logs = all('logs');
    var user = null;
    try {
      if (App.auth && App.auth.currentUser) user = App.auth.currentUser();
    } catch (e) { /* ignore */ }
    logs.push({
      id: uid('log'),
      at: new Date().toISOString(),
      userId: user ? user.id : 'system',
      userName: user ? user.name : '系统',
      module: module || '系统',
      action: action || '',
      target: target || '',
      detail: detail || ''
    });
    // 仅保留最近 500 条
    if (logs.length > 500) logs = logs.slice(logs.length - 500);
    save('logs', logs);
    return logs[logs.length - 1];
  }

  /* ---------- 站内消息 ---------- */
  function addMessage(userId, type, title, content) {
    if (!userId) return null;
    var msgs = all('messages');
    var msg = {
      id: uid('msg'),
      userId: userId,
      type: type || '系统通知',
      title: title || '',
      content: content || '',
      read: false,
      createdAt: new Date().toISOString()
    };
    msgs.push(msg);
    save('messages', msgs);
    return msg;
  }
  function unreadCount(userId) {
    return all('messages').filter(function (m) { return m.userId === userId && !m.read; }).length;
  }

  /* ============================================================
   * 演示数据 seed
   * ============================================================ */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtD(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fmtDT(d) { return fmtD(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function rel(days, h, m) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    if (h !== null && h !== undefined) d.setHours(h, m || 0, 0, 0);
    return d;
  }
  function dDate(days) { return fmtD(rel(days)); }
  function dDT(days, h, m) { return fmtDT(rel(days, h, m)); }
  function iso(days, h, m) { return rel(days, h, m).toISOString(); }

  function seed() {
    /* ---- 用户 ---- */
    var users = [
      { id: 'u_zhangwei', name: '张伟', role: 'admin', dept: '综合部', title: '办公室主任', active: true, color: '#1f3a5f', account: 'zhangwei', password: '123456' },
      { id: 'u_lina', name: '李娜', role: 'manager', dept: '综合部', title: '综合部主管', active: true, color: '#2b5c8a', account: 'lina', password: '123456' },
      { id: 'u_wangqiang', name: '王强', role: 'employee', dept: '综合部', title: '综合专员', active: true, color: '#3a8fb7', account: 'wangqiang', password: '123456' },
      { id: 'u_zhaomin', name: '赵敏', role: 'employee', dept: '综合部', title: '行政专员', active: true, color: '#4a9c8c', account: 'zhaomin', password: '123456' },
      { id: 'u_liulei', name: '刘磊', role: 'employee', dept: '技术部', title: '平台工程师', active: true, color: '#7a5c9c', account: 'liulei', password: '123456' },
      { id: 'u_sunli', name: '孙丽', role: 'manager', dept: '技术部', title: '技术部主管', active: true, color: '#b7791f', account: 'sunli', password: '123456' }
    ];

    /* ---- 看板 ---- */
    var boards = [
      { id: 'b_comp', name: '综合督办看板', dept: '综合部' },
      { id: 'b_proj', name: '重点项目看板', dept: '技术部' },
      { id: 'b_admin', name: '行政事务看板', dept: '综合部' }
    ];

    /* ---- 任务 ---- */
    var tasks = [
      { id: 't1', title: '季度综合督查问题整改', desc: '针对季度督查发现的问题逐项整改并形成台账。', boardId: 'b_comp', assigneeId: 'u_wangqiang', creatorId: 'u_lina', priority: 'high', status: 'doing', start: dDate(-5), due: dDate(2), progress: 60, supervised: false, dept: '综合部', createdAt: iso(-5, 9, 0) },
      { id: 't2', title: '年度工作总结材料汇总', desc: '收集各科室材料，统稿形成年度总结。', boardId: 'b_comp', assigneeId: 'u_zhaomin', creatorId: 'u_lina', priority: 'high', status: 'review', start: dDate(-8), due: dDate(-1), progress: 80, supervised: false, dept: '综合部', createdAt: iso(-8, 9, 0) },
      { id: 't3', title: '内网门户信息更新', desc: '更新门户公告与办事指南栏目内容。', boardId: 'b_comp', assigneeId: 'u_lina', creatorId: 'u_zhangwei', priority: 'medium', status: 'todo', start: dDate(0), due: dDate(5), progress: 0, supervised: false, dept: '综合部', createdAt: iso(-1, 9, 0) },
      { id: 't4', title: '一体化办公平台一期上线', desc: '完成一期功能上线部署与用户培训。', boardId: 'b_proj', assigneeId: 'u_liulei', creatorId: 'u_zhangwei', priority: 'high', status: 'doing', start: dDate(-10), due: dDate(10), progress: 45, supervised: false, dept: '技术部', createdAt: iso(-10, 9, 0) },
      { id: 't5', title: '数据共享交换接口联调', desc: '与兄弟单位完成接口联调与数据核验。', boardId: 'b_proj', assigneeId: 'u_liulei', creatorId: 'u_sunli', priority: 'medium', status: 'todo', start: dDate(1), due: dDate(7), progress: 0, supervised: false, dept: '技术部', createdAt: iso(-2, 9, 0) },
      { id: 't6', title: '平台安全等保测评准备', desc: '整理等保测评材料，完成自查整改。', boardId: 'b_proj', assigneeId: 'u_sunli', creatorId: 'u_zhangwei', priority: 'high', status: 'review', start: dDate(-12), due: dDate(-3), progress: 70, supervised: false, dept: '技术部', createdAt: iso(-12, 9, 0) },
      { id: 't7', title: '办公用品季度盘点', desc: '完成办公用品清点并更新出入库记录。', boardId: 'b_admin', assigneeId: 'u_zhaomin', creatorId: 'u_lina', priority: 'low', status: 'done', start: dDate(-15), due: dDate(-5), progress: 100, supervised: false, dept: '综合部', createdAt: iso(-15, 9, 0) },
      { id: 't8', title: '公务用车调度安排', desc: '根据申请合理调度本周公务用车。', boardId: 'b_admin', assigneeId: 'u_wangqiang', creatorId: 'u_lina', priority: 'medium', status: 'doing', start: dDate(-2), due: dDate(1), progress: 50, supervised: false, dept: '综合部', createdAt: iso(-2, 9, 0) },
      { id: 't9', title: '会议室设备检修', desc: '检修投影、音响与视频会议设备。', boardId: 'b_admin', assigneeId: 'u_zhaomin', creatorId: 'u_lina', priority: 'low', status: 'todo', start: dDate(1), due: dDate(4), progress: 0, supervised: false, dept: '综合部', createdAt: iso(-1, 9, 0) },
      { id: 't10', title: '公文流转制度修订', desc: '结合新要求修订公文流转管理办法。', boardId: 'b_comp', assigneeId: 'u_lina', creatorId: 'u_zhangwei', priority: 'medium', status: 'done', start: dDate(-20), due: dDate(-8), progress: 100, supervised: false, dept: '综合部', createdAt: iso(-20, 9, 0) }
    ];

    /* ---- 文档 ---- */
    var docs = [
      { id: 'd1', title: '一体化办公平台建设方案', dept: '综合部', tags: ['方案', '重点'], ownerId: 'u_zhangwei', updatedAt: iso(-1, 16, 20), createdAt: iso(-20, 9, 0) },
      { id: 'd2', title: '2026年综合部工作计划', dept: '综合部', tags: ['计划'], ownerId: 'u_lina', updatedAt: iso(-3, 10, 0), createdAt: iso(-15, 9, 0) },
      { id: 'd3', title: '信息安全管理办法', dept: '技术部', tags: ['制度', '安全'], ownerId: 'u_sunli', updatedAt: iso(-6, 14, 30), createdAt: iso(-30, 9, 0) },
      { id: 'd4', title: '会议管理制度（试行）', dept: '综合部', tags: ['制度'], ownerId: 'u_lina', updatedAt: iso(-10, 11, 0), createdAt: iso(-40, 9, 0) }
    ];

    var d1v1 = '<h2>一体化办公平台建设方案</h2><p>为提升机关办公效率，拟建设一体化办公平台，整合任务、文档、会议、审批与台账等核心场景。</p><p>一、建设目标：实现办公事项线上化、流程化、协同化。</p>';
    var d1v2 = '<h2>一体化办公平台建设方案</h2><p>为提升机关办公效率，拟建设一体化办公平台，整合任务、文档、会议、审批与台账等核心场景。</p><p>一、建设目标：实现办公事项线上化、流程化、协同化。</p><p>二、建设内容：任务督办、文档协同、会议管理、审批流转、台账统计五大模块。</p>';
    var d1v3 = d1v2 + '<p>三、实施计划：分两期建设，一期完成核心模块上线，二期完善统计分析能力。</p>';
    var d2v1 = '<h2>2026年综合部工作计划</h2><p>围绕机关中心工作，做好综合协调、文字材料、督查督办与后勤保障。</p>';
    var d2v2 = d2v1 + '<ul><li>加强督查督办，确保重点任务按时完成；</li><li>推进办公平台应用，提升协同效率。</li></ul>';
    var d3v1 = '<h2>信息安全管理办法</h2><p>为规范信息系统安全管理，保障数据安全，制定本办法。</p><p>第一条 各科室应落实信息安全责任制。</p>';
    var d4v1 = '<h2>会议管理制度（试行）</h2><p>为规范会议组织，提高会议效率，制定本制度。</p><p>第一条 会议应提前预约并明确议题。</p>';

    var docVersions = [
      { id: 'dv1', docId: 'd1', version: 1, editorId: 'u_zhangwei', content: d1v1, createdAt: iso(-20, 9, 0) },
      { id: 'dv2', docId: 'd1', version: 2, editorId: 'u_lina', content: d1v2, createdAt: iso(-5, 15, 0) },
      { id: 'dv3', docId: 'd1', version: 3, editorId: 'u_zhangwei', content: d1v3, createdAt: iso(-1, 16, 20) },
      { id: 'dv4', docId: 'd2', version: 1, editorId: 'u_lina', content: d2v1, createdAt: iso(-15, 9, 0) },
      { id: 'dv5', docId: 'd2', version: 2, editorId: 'u_zhaomin', content: d2v2, createdAt: iso(-3, 10, 0) },
      { id: 'dv6', docId: 'd3', version: 1, editorId: 'u_sunli', content: d3v1, createdAt: iso(-6, 14, 30) },
      { id: 'dv7', docId: 'd4', version: 1, editorId: 'u_lina', content: d4v1, createdAt: iso(-10, 11, 0) }
    ];
    // 当前正文取最新版本
    docs[0].content = d1v3; docs[1].content = d2v2; docs[2].content = d3v1; docs[3].content = d4v1;

    var docComments = [
      { id: 'dc1', docId: 'd1', authorId: 'u_lina', content: '建设目标清晰，建议补充各模块的责任分工。', createdAt: iso(-4, 10, 30) },
      { id: 'dc2', docId: 'd1', authorId: 'u_wangqiang', content: '实施计划时间节点是否再细化到月？', createdAt: iso(-2, 11, 0) },
      { id: 'dc3', docId: 'd2', authorId: 'u_zhangwei', content: '整体思路可行，注意与年度重点任务对齐。', createdAt: iso(-2, 15, 20) }
    ];

    /* ---- 会议 ---- */
    var meetings = [
      { id: 'm1', title: '平台一期上线启动会', datetime: dDT(2, 9, 30), location: '第一会议室', organizerId: 'u_zhangwei', attendeeIds: ['u_lina', 'u_liulei', 'u_sunli'], agenda: '1. 介绍一期上线总体安排\n2. 明确各科室分工\n3. 部署上线前准备工作\n4. 讨论风险与应对', status: '', minutes: '' },
      { id: 'm2', title: '综合部周工作例会', datetime: dDT(-1, 10, 0), location: '第二会议室', organizerId: 'u_lina', attendeeIds: ['u_wangqiang', 'u_zhaomin'], agenda: '1. 上周工作完成情况通报\n2. 本周重点工作安排\n3. 待协调事项讨论', status: '', minutes: '' },
      { id: 'm3', title: '等保测评协调会', datetime: dDT(0, 14, 0), location: '技术部会议室', organizerId: 'u_sunli', attendeeIds: ['u_liulei', 'u_zhangwei'], agenda: '1. 通报等保测评进度\n2. 明确整改责任分工\n3. 确定复测时间', status: '', minutes: '' },
      { id: 'm4', title: '年度预算评审会', datetime: dDT(-3, 9, 0), location: '第一会议室', organizerId: 'u_zhangwei', attendeeIds: ['u_lina', 'u_sunli'], agenda: '1. 汇报年度预算编制情况\n2. 评审重点项目预算\n3. 形成评审意见', status: '', minutes: '<h3>年度预算评审会 · 会议纪要</h3><p><strong>会议时间：</strong>' + dDT(-3, 9, 0).replace('T', ' ') + '</p><p><strong>会议地点：</strong>第一会议室</p><p><strong>组织人：</strong>张伟</p><p><strong>参会人：</strong>李娜、孙丽</p><h4>一、议程与讨论</h4><ol><li>汇报年度预算编制情况：各科室预算总体平衡。</li><li>评审重点项目预算：一体化平台项目预算予以保障。</li><li>形成评审意见：按程序报批后执行。</li></ol><h4>二、会议决议</h4><p>原则通过年度预算编制方案，按程序报批。</p><h4>三、待办事项</h4><ul><li>待办：李娜汇总评审意见并报批</li><li>待办：孙丽完善技术项目预算明细</li></ul>' }
    ];

    /* ---- 表单模板 ---- */
    var templates = [
      {
        id: 'tp_leave', name: '请假申请',
        fields: [
          { key: 'leaveType', label: '请假类型', type: 'select', options: ['事假', '病假', '年假', '调休'] },
          { key: 'startDate', label: '开始日期', type: 'date' },
          { key: 'endDate', label: '结束日期', type: 'date' },
          { key: 'reason', label: '请假事由', type: 'textarea' }
        ],
        chain: [{ label: '直属主管', approverId: 'u_lina' }, { label: '部门负责人', approverId: 'u_zhangwei' }]
      },
      {
        id: 'tp_seal', name: '用章申请',
        fields: [
          { key: 'sealType', label: '印章类型', type: 'select', options: ['公章', '合同章', '财务章'] },
          { key: 'fileName', label: '文件名称', type: 'text' },
          { key: 'useReason', label: '用章事由', type: 'textarea' }
        ],
        chain: [{ label: '综合部主管', approverId: 'u_lina' }, { label: '办公室主任', approverId: 'u_zhangwei' }]
      },
      {
        id: 'tp_purchase', name: '采购申请',
        fields: [
          { key: 'itemName', label: '采购物品', type: 'text' },
          { key: 'amount', label: '预算金额(元)', type: 'number' },
          { key: 'supplier', label: '拟选供应商', type: 'text' },
          { key: 'remark', label: '采购说明', type: 'textarea' }
        ],
        chain: [{ label: '部门主管', approverId: 'u_lina' }, { label: '分管领导', approverId: 'u_zhangwei' }]
      },
      {
        id: 'tp_reimburse', name: '报销申请',
        fields: [
          { key: 'costType', label: '费用类型', type: 'select', options: ['差旅费', '办公费', '会议费', '其他'] },
          { key: 'amount', label: '报销金额(元)', type: 'number' },
          { key: 'reason', label: '报销事由', type: 'textarea' }
        ],
        chain: [{ label: '直属主管', approverId: 'u_lina' }]
      }
    ];

    /* ---- 审批实例 ---- */
    var approvals = [
      {
        id: 'ap1', templateId: 'tp_leave', templateName: '请假申请', applicantId: 'u_wangqiang',
        values: { leaveType: '事假', startDate: dDate(3), endDate: dDate(4), reason: '家中有事需要处理，申请事假两天。' },
        status: '审批中', currentNode: 0,
        chain: [{ label: '直属主管', approverId: 'u_lina' }, { label: '部门负责人', approverId: 'u_zhangwei' }],
        createdAt: iso(-1, 9, 0),
        history: [{ node: 0, nodeLabel: '提交申请', approverId: 'u_wangqiang', action: '提交', comment: '', at: iso(-1, 9, 0) }]
      },
      {
        id: 'ap2', templateId: 'tp_purchase', templateName: '采购申请', applicantId: 'u_zhaomin',
        values: { itemName: '办公打印机', amount: 3200, supplier: '市办公设备商城', remark: '现有打印机老化，申请更换一台。' },
        status: '已通过', currentNode: 2,
        chain: [{ label: '部门主管', approverId: 'u_lina' }, { label: '分管领导', approverId: 'u_zhangwei' }],
        createdAt: iso(-5, 10, 0),
        history: [
          { node: 0, nodeLabel: '提交申请', approverId: 'u_zhaomin', action: '提交', comment: '', at: iso(-5, 10, 0) },
          { node: 0, nodeLabel: '部门主管', approverId: 'u_lina', action: '通过', comment: '同意采购。', at: iso(-4, 9, 30) },
          { node: 1, nodeLabel: '分管领导', approverId: 'u_zhangwei', action: '通过', comment: '同意，按程序办理。', at: iso(-3, 15, 0) }
        ]
      },
      {
        id: 'ap3', templateId: 'tp_reimburse', templateName: '报销申请', applicantId: 'u_wangqiang',
        values: { costType: '差旅费', amount: 860, reason: '赴外地参加业务培训产生的交通与住宿费用。' },
        status: '已驳回', currentNode: 0,
        chain: [{ label: '直属主管', approverId: 'u_lina' }],
        createdAt: iso(-3, 10, 0),
        history: [
          { node: 0, nodeLabel: '提交申请', approverId: 'u_wangqiang', action: '提交', comment: '', at: iso(-3, 10, 0) },
          { node: 0, nodeLabel: '直属主管', approverId: 'u_lina', action: '驳回', comment: '票据不全，请补充后重新提交。', at: iso(-2, 11, 0) }
        ]
      },
      {
        id: 'ap4', templateId: 'tp_seal', templateName: '用章申请', applicantId: 'u_zhaomin',
        values: { sealType: '公章', fileName: '对外合作框架协议', useReason: '与协作单位签署框架协议需加盖公章。' },
        status: '审批中', currentNode: 1,
        chain: [{ label: '综合部主管', approverId: 'u_lina' }, { label: '办公室主任', approverId: 'u_zhangwei' }],
        createdAt: iso(-2, 9, 0),
        history: [
          { node: 0, nodeLabel: '提交申请', approverId: 'u_zhaomin', action: '提交', comment: '', at: iso(-2, 9, 0) },
          { node: 0, nodeLabel: '综合部主管', approverId: 'u_lina', action: '通过', comment: '同意用章。', at: iso(-1, 10, 0) }
        ]
      }
    ];

    /* ---- 台账 ---- */
    var projectRows = [
      { id: 'pr1', name: '一体化办公平台一期', owner: '刘磊', dept: '技术部', budget: 1200000, used: 560000, status: '进行中', start: dDate(-60) },
      { id: 'pr2', name: '内网门户升级改造', owner: '孙丽', dept: '技术部', budget: 480000, used: 300000, status: '进行中', start: dDate(-45) },
      { id: 'pr3', name: '办公设备更新采购', owner: '赵敏', dept: '综合部', budget: 150000, used: 150000, status: '已完成', start: dDate(-90) },
      { id: 'pr4', name: '档案数字化整理', owner: '王强', dept: '综合部', budget: 220000, used: 80000, status: '进行中', start: dDate(-30) },
      { id: 'pr5', name: '会议室智能化改造', owner: '赵敏', dept: '综合部', budget: 260000, used: 120000, status: '已暂停', start: dDate(-40) },
      { id: 'pr6', name: '数据共享交换平台', owner: '刘磊', dept: '技术部', budget: 900000, used: 450000, status: '进行中', start: dDate(-50) },
      { id: 'pr7', name: '网络机房安全加固', owner: '孙丽', dept: '技术部', budget: 350000, used: 350000, status: '已完成', start: dDate(-120) },
      { id: 'pr8', name: '公务用车信息化调度', owner: '王强', dept: '综合部', budget: 180000, used: 60000, status: '进行中', start: dDate(-20) },
      { id: 'pr9', name: '无纸化会议系统', owner: '刘磊', dept: '技术部', budget: 420000, used: 0, status: '已暂停', start: dDate(-15) },
      { id: 'pr10', name: '机关文化环境建设', owner: '李娜', dept: '综合部', budget: 130000, used: 130000, status: '已完成', start: dDate(-100) }
    ];
    var assetRows = [
      { id: 'ar1', name: '台式计算机', code: 'ZC-2024-001', user: '王强', dept: '综合部', category: '信息化设备', status: '在用', purchase: dDate(-300) },
      { id: 'ar2', name: '激光打印机', code: 'ZC-2024-002', user: '赵敏', dept: '综合部', category: '办公设备', status: '在用', purchase: dDate(-280) },
      { id: 'ar3', name: '会议投影仪', code: 'ZC-2024-003', user: '赵敏', dept: '综合部', category: '办公设备', status: '维修', purchase: dDate(-260) },
      { id: 'ar4', name: '笔记本电脑', code: 'ZC-2024-004', user: '刘磊', dept: '技术部', category: '信息化设备', status: '在用', purchase: dDate(-240) },
      { id: 'ar5', name: '服务器机柜', code: 'ZC-2024-005', user: '孙丽', dept: '技术部', category: '信息化设备', status: '在用', purchase: dDate(-220) },
      { id: 'ar6', name: '办公桌椅', code: 'ZC-2024-006', user: '李娜', dept: '综合部', category: '家具', status: '在用', purchase: dDate(-500) },
      { id: 'ar7', name: '公务轿车', code: 'ZC-2024-007', user: '王强', dept: '综合部', category: '车辆', status: '在用', purchase: dDate(-600) },
      { id: 'ar8', name: '服务器', code: 'ZC-2024-008', user: '刘磊', dept: '技术部', category: '信息化设备', status: '在用', purchase: dDate(-400) },
      { id: 'ar9', name: '文件柜', code: 'ZC-2024-009', user: '赵敏', dept: '综合部', category: '家具', status: '闲置', purchase: dDate(-350) },
      { id: 'ar10', name: '旧式打印一体机', code: 'ZC-2024-010', user: '-', dept: '技术部', category: '办公设备', status: '报废', purchase: dDate(-800) }
    ];

    var ledgers = [
      {
        id: 'lp_project', name: '项目台账', type: 'project',
        columns: [
          { key: 'name', label: '项目名称', type: 'text' },
          { key: 'owner', label: '负责人', type: 'text' },
          { key: 'dept', label: '所属部门', type: 'text' },
          { key: 'budget', label: '预算金额(元)', type: 'number' },
          { key: 'used', label: '已用金额(元)', type: 'number' },
          { key: 'status', label: '状态', type: 'select', options: ['进行中', '已完成', '已暂停'] },
          { key: 'start', label: '开始日期', type: 'date' }
        ],
        rows: projectRows
      },
      {
        id: 'lp_asset', name: '资产台账', type: 'asset',
        columns: [
          { key: 'name', label: '资产名称', type: 'text' },
          { key: 'code', label: '资产编号', type: 'text' },
          { key: 'user', label: '使用人', type: 'text' },
          { key: 'dept', label: '部门', type: 'text' },
          { key: 'category', label: '类别', type: 'select', options: ['办公设备', '信息化设备', '家具', '车辆'] },
          { key: 'status', label: '状态', type: 'select', options: ['在用', '闲置', '维修', '报废'] },
          { key: 'purchase', label: '购置日期', type: 'date' }
        ],
        rows: assetRows
      }
    ];

    /* ---- 站内消息 ---- */
    var messages = [
      { id: 'msg1', userId: 'u_wangqiang', type: '任务分配', title: '新任务：季度综合督查问题整改', content: '李娜将任务“季度综合督查问题整改”分配给您，截止日期 ' + dDate(2) + '，优先级：高。', read: false, createdAt: iso(-1, 9, 5) },
      { id: 'msg2', userId: 'u_lina', type: '审批提醒', title: '待您审批：请假申请', content: '王强提交的请假申请待您审批，请及时处理。', read: false, createdAt: iso(-1, 9, 10) },
      { id: 'msg3', userId: 'u_zhangwei', type: '审批提醒', title: '待您审批：用章申请', content: '赵敏提交的用章申请已由李娜通过，现流转至您审批。', read: false, createdAt: iso(-1, 10, 5) },
      { id: 'msg4', userId: 'u_zhangwei', type: '会议提醒', title: '会议提醒：平台一期上线启动会', content: '会议将于 ' + dDT(2, 9, 30).replace('T', ' ') + ' 在第一会议室召开。', read: false, createdAt: iso(-1, 8, 0) },
      { id: 'msg5', userId: 'u_zhangwei', type: '文档评论', title: '文档被评论', content: '李娜评论了文档《一体化办公平台建设方案》。', read: true, createdAt: iso(-4, 10, 35) },
      { id: 'msg6', userId: 'u_zhaomin', type: '任务分配', title: '新任务：会议室设备检修', content: '李娜将任务“会议室设备检修”分配给您，截止日期 ' + dDate(4) + '。', read: false, createdAt: iso(-1, 9, 20) },
      { id: 'msg7', userId: 'u_lina', type: '系统通知', title: '系统通知', content: '欢迎使用企业内网高效办公一体化工作台。', read: true, createdAt: iso(-10, 9, 0) },
      { id: 'msg8', userId: 'u_liulei', type: '会议提醒', title: '会议提醒：等保测评协调会', content: '会议将于 ' + dDT(0, 14, 0).replace('T', ' ') + ' 在技术部会议室召开。', read: false, createdAt: iso(-1, 14, 0) },
      { id: 'msg9', userId: 'u_wangqiang', type: '审批提醒', title: '审批结果：报销申请已驳回', content: '您提交的报销申请已被李娜驳回：票据不全，请补充后重新提交。', read: false, createdAt: iso(-2, 11, 5) },
      { id: 'msg10', userId: 'u_sunli', type: '文档评论', title: '文档更新', content: '《信息安全管理办法》已更新至新版本。', read: true, createdAt: iso(-6, 14, 35) }
    ];

    /* ---- 历史日志 ---- */
    var logs = [
      { id: 'log1', at: iso(-5, 9, 0), userId: 'u_zhaomin', userName: '赵敏', module: '审批中心', action: '提交审批', target: '采购申请', detail: '提交采购申请：办公打印机，金额3200元' },
      { id: 'log2', at: iso(-4, 9, 30), userId: 'u_lina', userName: '李娜', module: '审批中心', action: '审批通过', target: '采购申请', detail: '同意采购。' },
      { id: 'log3', at: iso(-3, 15, 0), userId: 'u_zhangwei', userName: '张伟', module: '审批中心', action: '审批通过', target: '采购申请', detail: '同意，按程序办理。' },
      { id: 'log4', at: iso(-2, 11, 0), userId: 'u_lina', userName: '李娜', module: '审批中心', action: '审批驳回', target: '报销申请', detail: '票据不全，请补充后重新提交。' },
      { id: 'log5', at: iso(-1, 16, 20), userId: 'u_zhangwei', userName: '张伟', module: '文档协同', action: '保存版本', target: '一体化办公平台建设方案', detail: '保存文档并生成版本 v3' },
      { id: 'log6', at: iso(-1, 9, 5), userId: 'u_lina', userName: '李娜', module: '任务管理', action: '分配任务', target: '季度综合督查问题整改', detail: '将任务分配给王强' }
    ];

    write('users', users);
    write('boards', boards);
    write('tasks', tasks);
    write('docs', docs);
    write('docVersions', docVersions);
    write('docComments', docComments);
    write('meetings', meetings);
    write('templates', templates);
    write('approvals', approvals);
    write('ledgers', ledgers);
    write('messages', messages);
    write('logs', logs);
    write('currentUserId', 'u_zhangwei');
    write('seeded', true);
    console.log('[store] 演示数据已初始化');
  }

  /* ---------- 初始化 ---------- */
  function init() {
    var hadBackend = loadFromBackend();
    _bootLoaded = true;
    if (!hadBackend && !read('seeded', false)) {
      seed();
    }
    // 兼容：若 currentUserId 对应用户不存在则回退
    if (!find('users', getCurrentUserId())) setCurrentUserId('u_zhangwei');
    if (!hadBackend) pushState();
  }

  function reset() {
    COLLECTIONS.forEach(function (k) { localStorage.removeItem(PREFIX + k); });
    localStorage.removeItem(PREFIX + 'currentUserId');
    localStorage.removeItem(PREFIX + 'seeded');
    seed();
    console.log('[store] 数据已重置');
    pushState();
  }

  /* ---------- 对外 API ---------- */
  App.store = {
    PREFIX: PREFIX,
    uid: uid,
    clone: clone,
    read: read,
    write: write,
    all: all,
    save: save,
    insert: insert,
    update: update,
    remove: remove,
    find: find,
    getCurrentUserId: getCurrentUserId,
    setCurrentUserId: setCurrentUserId,
    addLog: addLog,
    addMessage: addMessage,
    unreadCount: unreadCount,
    init: init,
    reset: reset,
    seed: seed
  };
})();
