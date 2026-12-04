/* =============================================================
 * app.js —— 启动引导
 * 初始化 store → 渲染整体框架 → 注册并启动路由
 * ============================================================= */
(function () {
  'use strict';
  var App = (window.App = window.App || {});

  function boot() {
    try {
      App.store.init();
    } catch (e) {
      console.error('[app] 初始化数据失败:', e);
    }
    try {
      App.components.renderShell(document.getElementById('app'));
      App.router.start();
      console.log('[app] 高效办公一体化工作台已启动');
    } catch (e) {
      console.error('[app] 启动失败:', e);
      var app = document.getElementById('app');
      if (app) app.innerHTML = '<div class="empty-state">应用启动失败：' + (e && e.message ? e.message : e) + '</div>';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
