(function () {
  "use strict";

  var games = Array.isArray(window.GAMES) ? window.GAMES : [];
  var categories = Array.isArray(window.CATEGORIES) ? window.CATEGORIES : [{ id: "semua", label: "Semua" }];
  var activeFilter = "semua";

  var grid = document.getElementById("game-grid");
  var filters = document.getElementById("filters");
  var emptyNote = document.getElementById("empty-note");
  var randomBtn = document.getElementById("random-game");
  var randomNote = document.getElementById("random-note");
  var promptLabel = document.getElementById("prompt-label");
  var promptText = document.getElementById("prompt-text");

  var SVG_NS = "http://www.w3.org/2000/svg";
  var SOON_STYLES = [
    { color: "#FFE59A", shape: "circle" },
    { color: "#FFC2CF", shape: "blocks" },
    { color: "#B5F2DB", shape: "mountain" },
    { color: "#C9D6FF", shape: "star" }
  ];

  // Hanya izinkan tautan relatif atau http(s).
  function safeUrl(url) {
    if (typeof url !== "string" || url.trim() === "") return null;
    var trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
    return trimmed;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  function shapeIcon(shape) {
    var svg = svgEl("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    var ink = "#14183A";
    if (shape === "circle") {
      svg.appendChild(svgEl("circle", { cx: 50, cy: 50, r: 30, fill: ink }));
    } else if (shape === "blocks") {
      svg.appendChild(svgEl("rect", { x: 20, y: 20, width: 26, height: 26, rx: 6, fill: ink }));
      svg.appendChild(svgEl("rect", { x: 54, y: 54, width: 26, height: 26, rx: 6, fill: ink }));
    } else if (shape === "mountain") {
      svg.appendChild(svgEl("path", { d: "M14 76 L40 36 L56 58 L68 44 L86 76 Z", fill: ink }));
    } else {
      svg.appendChild(svgEl("path", { d: "M50 14 L60 40 L88 40 L65 57 L74 84 L50 67 L26 84 L35 57 L12 40 L40 40 Z", fill: ink }));
    }
    return svg;
  }

  function soonCard(index) {
    var style = SOON_STYLES[index % SOON_STYLES.length];
    var card = el("div", "card card-soon");
    var thumb = el("div", "card-thumb");
    thumb.style.background = style.color;
    thumb.appendChild(shapeIcon(style.shape));
    var body = el("div", "card-body");
    body.appendChild(el("span", "card-title", "Game " + (index + 1)));
    body.appendChild(el("span", "badge badge-soon", "Segera hadir"));
    card.appendChild(thumb);
    card.appendChild(body);
    return card;
  }

  function gameCard(game, index) {
    var href = safeUrl(game.url);
    var card = el(href ? "a" : "div", "card");
    if (href) card.href = href;

    var thumb = el("div", "card-thumb");
    var src = safeUrl(game.thumb);
    if (src) {
      var img = el("img");
      img.src = src;
      img.alt = "";
      img.loading = "lazy";
      thumb.appendChild(img);
    } else {
      var style = SOON_STYLES[index % SOON_STYLES.length];
      thumb.style.background = game.color || style.color;
      thumb.appendChild(shapeIcon(style.shape));
    }

    var body = el("div", "card-body");
    body.appendChild(el("span", "card-title", game.title || "Tanpa judul"));
    if (game.isNew) body.appendChild(el("span", "badge", "BARU"));

    card.appendChild(thumb);
    card.appendChild(body);
    return card;
  }

  function renderFilters() {
    filters.textContent = "";
    categories.forEach(function (cat) {
      var btn = el("button", "chip", cat.label);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(cat.id === activeFilter));
      btn.addEventListener("click", function () {
        activeFilter = cat.id;
        renderFilters();
        renderGrid();
      });
      filters.appendChild(btn);
    });
  }

  function renderGrid() {
    grid.textContent = "";
    if (games.length === 0) {
      for (var i = 0; i < 4; i++) grid.appendChild(soonCard(i));
      emptyNote.hidden = true;
      return;
    }
    var shown = games.filter(function (g) {
      return activeFilter === "semua" || (Array.isArray(g.tags) && g.tags.indexOf(activeFilter) !== -1);
    });
    shown.forEach(function (g, i) { grid.appendChild(gameCard(g, i)); });
    emptyNote.hidden = shown.length > 0;
  }

  function setupRandom() {
    var playable = games.filter(function (g) { return safeUrl(g.url); });
    randomBtn.addEventListener("click", function () {
      if (playable.length === 0) {
        randomNote.textContent = "Game pertama sedang dibuat. Cek lagi sebentar lagi.";
        return;
      }
      var pick = playable[Math.floor(Math.random() * playable.length)];
      window.location.href = safeUrl(pick.url);
    });
  }

  function renderPrompt() {
    for (var i = games.length - 1; i >= 0; i--) {
      if (games[i].prompt) {
        promptLabel.textContent = (games[i].title || "game") + " · prompt.md";
        promptText.textContent = games[i].prompt;
        return;
      }
    }
  }

  function setupTheme() {
    var root = document.documentElement;
    var toggle = document.getElementById("theme-toggle");
    var label = document.getElementById("theme-label");
    var metaColor = document.querySelector('meta[name="theme-color"]');
    if (!toggle) return;

    function apply(theme) {
      root.setAttribute("data-theme", theme);
      var dark = theme === "dark";
      label.textContent = dark ? "Tema terang" : "Tema gelap";
      toggle.setAttribute("aria-label", dark ? "Ganti ke tema terang" : "Ganti ke tema gelap");
      if (metaColor) metaColor.setAttribute("content", dark ? "#0E1126" : "#2F5BEA");
    }

    apply(root.getAttribute("data-theme") === "dark" ? "dark" : "light");

    toggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      apply(next);
      try { localStorage.setItem("theme", next); } catch (e) {}
    });
  }

  renderFilters();
  renderGrid();
  setupRandom();
  renderPrompt();
  setupTheme();
})();
