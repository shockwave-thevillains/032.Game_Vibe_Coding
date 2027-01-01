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
    var text = el("div", "card-text");
    text.appendChild(el("span", "card-title", game.title || "Tanpa judul"));
    if (game.creator) text.appendChild(el("span", "card-creator", creatorText(game.creator)));
    body.appendChild(text);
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

  // Nama AI pembuat game, tampil sebagai baris kecil di bawah judul.
  function creatorText(creator) {
    return String(creator);
  }

  function categoryLabel(id) {
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === id) return categories[i].label;
    }
    return null;
  }

  // Game unggulan: yang ditandai featured, kalau tidak ada pakai game terbaru (terakhir di daftar).
  function pickFeatured() {
    for (var i = 0; i < games.length; i++) {
      if (games[i].featured) return games[i];
    }
    return games[games.length - 1];
  }

  function renderFeatured() {
    var side = document.getElementById("hero-side");
    if (!side || games.length === 0) return;
    var game = pickFeatured();
    var href = safeUrl(game.url);
    var src = safeUrl(game.thumb);

    side.textContent = "";
    var card = el("article", "feature");
    card.setAttribute("aria-labelledby", "feature-title");

    var media = el(href ? "a" : "div", "feature-media");
    if (href) {
      media.href = href;
      media.setAttribute("tabindex", "-1");
      media.setAttribute("aria-hidden", "true");
    }
    if (src) {
      var img = el("img");
      img.src = src;
      img.alt = "";
      media.appendChild(img);
    } else {
      media.style.background = game.color || SOON_STYLES[0].color;
      media.appendChild(shapeIcon("star"));
    }
    card.appendChild(media);

    var body = el("div", "feature-body");
    var text = el("div", "feature-text");
    var kicker = el("span", "feature-kicker", "Game unggulan");
    if (game.isNew) {
      kicker.appendChild(document.createTextNode(" "));
      kicker.appendChild(el("span", "badge", "BARU"));
    }
    text.appendChild(kicker);
    var title = el("h2", "feature-title", game.title || "Tanpa judul");
    title.id = "feature-title";
    text.appendChild(title);
    if (game.creator) text.appendChild(el("span", "feature-creator", creatorText(game.creator)));

    var meta = (Array.isArray(game.tags) ? game.tags : []).map(categoryLabel).filter(Boolean);
    if (game.needsKeyboard) meta.push("Butuh keyboard");
    if (meta.length) text.appendChild(el("p", "feature-meta", meta.join(" · ")));
    body.appendChild(text);

    if (href) {
      var play = el("a", "btn-feature");
      play.href = href;
      play.appendChild(svgPlay());
      play.appendChild(el("span", null, "Main sekarang"));
      body.appendChild(play);
    }
    card.appendChild(body);
    side.appendChild(card);

    // Maksimal tiga game lain di bawah kartu unggulan.
    var others = games.filter(function (g) { return g !== game && safeUrl(g.url); }).slice(-3).reverse();
    if (others.length) {
      var list = el("ul", "feature-more");
      list.setAttribute("aria-label", "Game lainnya");
      others.forEach(function (g, i) {
        var li = el("li");
        var a = el("a", "more-item");
        a.href = safeUrl(g.url);
        var thumb = el("span", "more-thumb");
        var t = safeUrl(g.thumb);
        if (t) {
          var im = el("img");
          im.src = t;
          im.alt = "";
          im.loading = "lazy";
          thumb.appendChild(im);
        } else {
          thumb.style.background = g.color || SOON_STYLES[i % SOON_STYLES.length].color;
        }
        a.appendChild(thumb);
        a.appendChild(el("span", "more-title", g.title || "Tanpa judul"));
        if (g.creator) a.appendChild(el("span", "more-creator", creatorText(g.creator)));
        li.appendChild(a);
        list.appendChild(li);
      });
      side.appendChild(list);
    }
  }

  function svgPlay() {
    var svg = svgEl("svg", { viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" });
    svg.appendChild(svgEl("path", { d: "M6 4l14 8-14 8z", fill: "currentColor" }));
    return svg;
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
  renderFeatured();
  setupTheme();
})();
