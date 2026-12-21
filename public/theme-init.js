(function () {
  try {
    var t = localStorage.getItem('vite-ui-theme') || localStorage.getItem('ds_ai_theme') || 'dark';
    if (t === 'system') {
      t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    var root = document.documentElement;
    if (t === 'light') {
      root.classList.add('light', 'light-theme');
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#f8fafc');
    } else {
      root.classList.add('dark');
    }
    if (localStorage.getItem('vit_reduced_motion') === 'true') {
      root.classList.add('reduced-motion');
    }
  } catch (e) {}
})();
