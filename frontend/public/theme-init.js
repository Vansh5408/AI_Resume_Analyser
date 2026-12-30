(function () {
  try {
    var stored = localStorage.getItem('cf-theme');
    var theme = stored === 'light' || stored === 'dark' ? stored : 'dark';
    var root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#07090F' : '#F7F7FA');
    }
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
