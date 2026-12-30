/* Shared header, footer, appearance menu and active-page state for every page. */
(function () {
  "use strict";
  // Each HTML page declares its own relative project root on this script tag.
  // This keeps links correct on localhost and GitHub Pages project subpaths.
  var ROOT = new URL(document.currentScript.getAttribute("data-root") || "./", window.location.href);
  var REPO_URL = "https://github.com/YOUR-USERNAME/nexus-free-trading-tools"; // PLACEHOLDER: set the real repository URL
  var TOOLS = [
    ["monte-carlo", "Monte Carlo"],
    ["position-size", "Position Size"],
    ["expectancy", "Expectancy"],
    ["drawdown-recovery", "Drawdown Recovery"]
  ];
  var LINKS = [
    ["Website", "https://nexus-studio-1ld.pages.dev"],
    ["Telegram Support: @Nexushqh", "https://t.me/Nexushqh"],
    ["X (Business): @Nexusstudioxc", "https://x.com/Nexusstudioxc"],
    ["GitHub Repo https://github.com/nexusstudioxc/free-trading-tool", REPO_URL]
  ];
  var current = document.body.getAttribute("data-page");

  function url(path) { return new URL(path, ROOT).href; }
  function toolLinks() {
    return TOOLS.map(function (t) {
      return '<a href="' + url("tools/" + t[0] + "/index.html") + '"' +
        (t[0] === current ? ' aria-current="page"' : "") + ">" + t[1] + "</a>";
    }).join("");
  }
  function external() {
    return LINKS.map(function (l) {
      return '<a href="' + l[1] + '" target="_blank" rel="noopener noreferrer">' + l[0] + "</a>";
    }).join("");
  }

  document.getElementById("site-header").innerHTML =
    '<a class="skip-link" href="#main">Skip to content</a>' +
    '<header class="navbar"><div class="container navbar-inner">' +
    '<a class="brand" href="' + url("index.html") + '">Nexus Studio</a>' +
    '<nav class="nav-links" aria-label="Tools">' + toolLinks() + "</nav>" +
    '<div class="menu-wrap">' +
    '<button type="button" class="menu-button" id="menu-button" aria-label="Open menu" aria-expanded="false" aria-controls="menu-panel">&#8942;</button>' +
    '<div class="menu-panel" id="menu-panel" hidden>' +
    '<div class="menu-section"><p class="menu-title">Appearance</p>' +
    '<div class="field"><label for="theme-select">Color theme</label><select id="theme-select"><option value="midnight-graphite">Midnight Graphite</option><option value="warm-light">Warm Light</option><option value="slate-blue">Slate Blue</option><option value="crystal-glass">Crystal Glass</option></select></div>' +
    '<div class="field"><label for="style-select">UI style</label><select id="style-select"><option value="minimal">Minimal</option><option value="compact">Compact</option><option value="contrast">High Contrast</option></select></div></div>' +
    '<nav class="menu-section" aria-label="Quick links"><p class="menu-title">Tools</p>' + toolLinks() + "</nav>" +
    '<div class="menu-section"><p class="menu-title">Contact &amp; Links</p>' + external() + "</div>" +
    "</div></div></div></header>";

  document.getElementById("site-footer").innerHTML =
    '<footer class="footer">Nexus Studio · Runs in your browser · Educational tools, not financial advice<br>' +
    '<a href="' + LINKS[0][1] + '" target="_blank" rel="noopener noreferrer">Website</a>' +
    '<a href="' + LINKS[1][1] + '" target="_blank" rel="noopener noreferrer">Support</a></footer>';

  var button = document.getElementById("menu-button");
  var panel = document.getElementById("menu-panel");
  var wrap = button.parentNode;
  var themeSelect = document.getElementById("theme-select");
  var styleSelect = document.getElementById("style-select");

  function sync() {
    themeSelect.value = window.NexusTheme.get("theme");
    styleSelect.value = window.NexusTheme.get("style");
  }
  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
  button.addEventListener("click", function () { setOpen(panel.hidden); });
  button.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); themeSelect.focus(); }
  });
  document.addEventListener("pointerdown", function (e) { if (!wrap.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !panel.hidden) { setOpen(false); button.focus(); }
  });
  wrap.addEventListener("focusout", function (e) {
    if (e.relatedTarget && !wrap.contains(e.relatedTarget)) setOpen(false);
  });
  themeSelect.addEventListener("change", function () { window.NexusTheme.set("theme", themeSelect.value); });
  styleSelect.addEventListener("change", function () { window.NexusTheme.set("style", styleSelect.value); });
  document.addEventListener("nexus:appearance", sync);
  sync();
})();
