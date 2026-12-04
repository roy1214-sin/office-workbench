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
    var user = null;
    try {
      user = App.auth.checkSession();
    } catch (e) {
      console.error('[app] 会话校验失败', e);
    }
    if (user) {
      startApp();
    } else {
      showLogin();
    }
  }

  function startApp() {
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

  function showLogin() {
    App.components.renderLogin(document.getElementById('app'), startApp);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
