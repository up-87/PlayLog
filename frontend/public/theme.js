// Runs before the page is drawn, so it never shows in the wrong colours while the app loads.
// The theme switcher takes over once the app is there.
(function () {
  var backgrounds = { light: '#f8f6ee', dark: '#1b1a17', 'good-vibes': '#faf5ff' }
  var theme
  try { theme = localStorage.getItem('theme') } catch (e) {}
  if (!backgrounds[theme]) {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  document.documentElement.dataset.theme = theme
  document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) { meta.setAttribute('content', backgrounds[theme]) })
})()
