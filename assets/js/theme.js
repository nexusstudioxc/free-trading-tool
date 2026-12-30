/* Nexus Studio appearance system: four coordinated themes, including Crystal Glass. */
(function () {
  "use strict";
  var root = document.documentElement;
  var OPTIONS = {
    theme: ["midnight-graphite", "warm-light", "slate-blue", "crystal-glass"],
    style: ["minimal", "compact", "contrast"]
  };
  var KEYS = { theme: "nexus-theme", style: "nexus-style" };
  var LEGACY = {
    "black-glass": "crystal-glass",
    "white-glass": "crystal-glass",
    "pure-black": "midnight-graphite",
    "pure-white": "warm-light",
    dark: "midnight-graphite",
    light: "warm-light"
  };
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* storage may be disabled */ } }
  function normalizeTheme(value) { return LEGACY[value] || value; }
  function apply(kind, value) {
    if (kind === "theme") value = normalizeTheme(value);
    if (!OPTIONS[kind] || OPTIONS[kind].indexOf(value) === -1) value = OPTIONS[kind][0];
    root.setAttribute("data-" + kind, value);
    return value;
  }
  function set(kind, value) {
    if (!OPTIONS[kind]) return;
    value = apply(kind, value);
    write(KEYS[kind], value);
    document.dispatchEvent(new CustomEvent("nexus:appearance"));
  }
  function load() {
    var theme = read(KEYS.theme);
    if (!theme) {
      var old = read("nexus-mc-theme");
      if (old) theme = old.indexOf("light") !== -1 ? "warm-light" : "midnight-graphite";
    }
    apply("theme", theme || "midnight-graphite");
    apply("style", read(KEYS.style) || "minimal");
  }
  load();
  window.addEventListener("storage", function () {
    load();
    document.dispatchEvent(new CustomEvent("nexus:appearance"));
  });
  window.NexusTheme = {
    set: set,
    get: function (kind) { return root.getAttribute("data-" + kind); },
    options: OPTIONS
  };
})();
