/* =============================================================
 * router.js —— 基于 hash 的视图切换
 * ============================================================= */
(function () {
  'use strict';

  var App = (window.App = window.App || {});
  var router = (App.router = {});
  var routes = {};
  var current = 'dashboard';

  router.register = function (name, renderFn) {
    routes[name] = renderFn;
  };
  router.go = function (name) {
    if (location.hash === '#' + name) {
      router.render();
    } else {
      location.hash = name;
    }
  };
  router.current = function () { return current; };

  function setActiveMenu(name) {
    var items = document.querySelectorAll('.nav-item');
    for (var i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-route') === name) items[i].classList.add('active');
      else items[i].classList.remove('active');
    }
  }

  router.render = function () {
    var hash = (location.hash || '').replace(/^#/, '');
    var name = (hash.split('/')[0] || 'dashboard').trim() || 'dashboard';

    if (!routes[name]) name = 'dashboard';
    if (!App.auth.canSeeMenu(name)) {
      App.components.toast('无权限访问该模块', 'error');
      name = 'dashboard';
    }
    current = name;

    var view = document.getElementById('view');
    if (!view) return;
    view.innerHTML = '';
    try {
      routes[name](view);
    } catch (e) {
      console.error('[router] 渲染视图出错:', name, e);
      view.innerHTML = '<div class="empty-state">页面加载出错：' + App.components.escapeHtml(e.message) + '</div>';
    }
    setActiveMenu(name);

    // 顶部标题 / 面包屑
    var label = App.components.menuLabel(name);
    var titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = label;
    var crumbEl = document.getElementById('page-crumb');
    if (crumbEl) crumbEl.textContent = '工作台 / ' + label;

    // 标题随视图切换后同步未读角标
    App.components.updateBellBadge();
    window.scrollTo(0, 0);
  };

  router.start = function () {
    window.addEventListener('hashchange', router.render);
    if (!location.hash) location.hash = 'dashboard';
    router.render();
  };
})();
