(function () {
  "use strict";

  var games = Array.isArray(window.GAMES) ? window.GAMES : [];
  var categories = Array.isArray(window.CATEGORIES) ? window.CATEGORIES : [{ id: "semua", label: "Semua" }];
  var activeFilter = "semua";
  var activeCreator = "semua";
  var NO_CREATOR = "__lainnya";
  var query = "";
  var RECENT_KEY = "recentGames";

  var $ = function (id) { return document.getElementById(id); };
  var SVG_NS = "http://www.w3.org/2000/svg";
  var ART_COLORS = ["#2B3F73", "#4A2B6B", "#1F5A5A", "#6B3B2B"];

  // Ikon kategori di sidebar (garis sederhana, tanpa aset luar).
  var CAT_ICONS = {
    semua: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
    cepat: ["M13 2L4 14h7l-1 8 9-12h-7z"],
    otak: ["M9 18h6", "M10 21h4", "M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z"],
    skor: ["M8 21h8", "M12 17v4", "M7 4h10v5a5 5 0 0 1-10 0z", "M17 6h3v2a3 3 0 0 1-3 3", "M7 6H4v2a3 3 0 0 0 3 3"],
    berdua: ["M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M2 21v-1a6 6 0 0 1 12 0v1", "M16 3.5a4 4 0 0 1 0 7.5", "M22 21v-1a6 6 0 0 0-4-5.6"],
    santai: ["M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"]
  };
  var CAT_FALLBACK = ["M20 12l-8 8-9-9V3h8z", "M7.5 7.5h.01"];
  var AI_ICON = ["M9 3v2", "M15 3v2", "M9 19v2", "M15 19v2", "M3 9h2", "M3 15h2", "M19 9h2", "M19 15h2", "M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M10 10h4v4h-4z"];
  var ALL_ICON = ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"];

  // Hanya izinkan tautan relatif atau http(s).
  function safeUrl(url) {
    if (typeof url !== "string" || url.trim() === "") return null;
    var t = url.trim();
    if (/^https?:\/\//i.test(t)) return t;
    if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return null;
    return t;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function strokeIcon(paths) {
    var svg = svgEl("svg", {
      viewBox: "0 0 24 24", width: 20, height: 20, fill: "none", stroke: "currentColor",
      "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"
    });
    paths.forEach(function (d) { svg.appendChild(svgEl("path", { d: d })); });
    return svg;
  }

  function playIcon() {
    var svg = svgEl("svg", { viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" });
    svg.appendChild(svgEl("path", { d: "M6 4l14 8-14 8z", fill: "currentColor" }));
    return svg;
  }

  function categoryLabel(id) {
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === id) return categories[i].label;
    }
    return null;
  }

  function gameKey(g) { return g.slug || g.url || g.title; }

  // Kartu membuka halaman pemain (bingkai game + tombol layar penuh).
  function playHref(g) {
    if (!safeUrl(g.url)) return null;
    return "play.html?g=" + encodeURIComponent(gameKey(g));
  }

  // ----- Daftar AI pembuat, dibangun otomatis dari field creator -----
  function creatorId(g) {
    var c = typeof g.creator === "string" ? g.creator.trim() : "";
    return c ? c.toLowerCase() : NO_CREATOR;
  }

  function buildCreators() {
    var map = {};
    games.forEach(function (g) {
      var id = creatorId(g);
      if (!map[id]) map[id] = { id: id, label: id === NO_CREATOR ? "Lainnya" : String(g.creator).trim(), count: 0 };
      map[id].count++;
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) {
      if (a.id === NO_CREATOR) return 1;
      if (b.id === NO_CREATOR) return -1;
      return b.count - a.count || a.label.localeCompare(b.label);
    });
    return [{ id: "semua", label: "Semua AI", count: games.length }].concat(list);
  }
  var creators = buildCreators();

  // ----- Riwayat "Baru dimainkan" (hanya di browser ini) -----
  function readRecent() {
    try {
      var list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function rememberPlay(game) {
    var key = gameKey(game);
    var list = readRecent().filter(function (k) { return k !== key; });
    list.unshift(key);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8))); } catch (e) {}
  }

  // ----- Kartu -----
  function tile(game, index) {
    var href = playHref(game);
    var card = el(href ? "a" : "div", "tile");
    if (href) {
      card.href = href;
      card.addEventListener("click", function () { rememberPlay(game); });
    }

    var src = safeUrl(game.thumb);
    if (src) {
      var img = el("img");
      img.src = src;
      img.alt = "";
      img.loading = "lazy";
      card.appendChild(img);
    } else {
      var art = el("div", "tile-art");
      art.style.background = game.color && /^#/.test(game.color) ? game.color : ART_COLORS[index % ART_COLORS.length];
      art.appendChild(strokeIcon(["M6 4l14 8-14 8z"]));
      card.appendChild(art);
    }

    if (game.isNew) card.appendChild(el("span", "badge", "Baru"));

    var cap = el("span", "tile-caption");
    cap.appendChild(el("span", "tile-title", game.title || "Tanpa judul"));
    if (game.creator) cap.appendChild(el("span", "tile-creator", String(game.creator)));
    card.appendChild(cap);
    return card;
  }

  function soonTile(text) {
    return el("div", "tile tile-soon", text);
  }

  // ----- Game unggulan -----
  function pickFeatured() {
    for (var i = 0; i < games.length; i++) if (games[i].featured) return games[i];
    return games[games.length - 1];
  }

  function renderFeatured() {
    var wrap = $("unggulan");
    wrap.textContent = "";
    if (games.length === 0) { wrap.hidden = true; return; }
    var game = pickFeatured();
    var href = playHref(game);

    var card = el("article", "featured");
    card.setAttribute("aria-labelledby", "featured-title");

    var media = el(href ? "a" : "div", "featured-media");
    if (href) {
      media.href = href;
      media.setAttribute("tabindex", "-1");
      media.setAttribute("aria-hidden", "true");
      media.addEventListener("click", function () { rememberPlay(game); });
    }
    var src = safeUrl(game.thumb);
    if (src) {
      var img = el("img");
      img.src = src;
      img.alt = "";
      media.appendChild(img);
    }
    card.appendChild(media);

    var info = el("div", "featured-info");
    var kicker = el("span", "kicker", "Game unggulan");
    if (game.isNew) {
      kicker.appendChild(document.createTextNode(" "));
      kicker.appendChild(el("span", "badge", "Baru"));
    }
    info.appendChild(kicker);

    var title = el("h2", "featured-title", game.title || "Tanpa judul");
    title.id = "featured-title";
    info.appendChild(title);
    if (game.creator) info.appendChild(el("span", "featured-creator", "Dibuat oleh " + String(game.creator)));

    var tagNames = (Array.isArray(game.tags) ? game.tags : []).map(categoryLabel).filter(Boolean);
    if (game.needsKeyboard) tagNames.push("Butuh keyboard");
    if (tagNames.length) {
      var ul = el("ul", "tags");
      ul.setAttribute("aria-label", "Keterangan");
      tagNames.forEach(function (t) { ul.appendChild(el("li", null, t)); });
      info.appendChild(ul);
    }

    var actions = el("div", "featured-actions");
    if (href) {
      var play = el("a", "btn btn-neon");
      play.href = href;
      play.appendChild(playIcon());
      play.appendChild(el("span", null, "Main sekarang"));
      play.addEventListener("click", function () { rememberPlay(game); });
      actions.appendChild(play);
    }
    if (game.prompt) {
      var see = el("a", "btn btn-soft", "Lihat prompt-nya");
      see.href = "#buat";
      actions.appendChild(see);
    }
    info.appendChild(actions);
    card.appendChild(info);
    wrap.appendChild(card);
  }

  // ----- Baris -----
  function renderNewRow() {
    var row = $("row-baru");
    row.textContent = "";
    var fresh = games.filter(function (g) { return g.isNew; });
    if (fresh.length === 0) fresh = games.slice();
    fresh.slice().reverse().forEach(function (g, i) { row.appendChild(tile(g, i)); });
    row.appendChild(soonTile(fresh.length ? "Game berikutnya sedang dibuat" : "Game pertama sedang dibuat"));
    updateArrows(row);
  }

  function renderRecentRow() {
    var keys = readRecent();
    var list = keys.map(function (k) {
      for (var i = 0; i < games.length; i++) if (gameKey(games[i]) === k) return games[i];
      return null;
    }).filter(Boolean);
    var section = $("terakhir");
    var nav = $("nav-recent");
    section.hidden = list.length === 0;
    nav.hidden = list.length === 0;
    var row = $("row-terakhir");
    row.textContent = "";
    list.forEach(function (g, i) { row.appendChild(tile(g, i)); });
  }

  function updateArrows(row) {
    var buttons = document.querySelectorAll('[data-scroll="' + row.id + '"]');
    var max = row.scrollWidth - row.clientWidth;
    buttons.forEach(function (b) {
      var dir = Number(b.getAttribute("data-dir"));
      b.disabled = max <= 2 || (dir < 0 ? row.scrollLeft <= 2 : row.scrollLeft >= max - 2);
    });
  }

  function setupArrows() {
    document.querySelectorAll("[data-scroll]").forEach(function (btn) {
      var row = $(btn.getAttribute("data-scroll"));
      if (!row) return;
      btn.addEventListener("click", function () {
        var dir = Number(btn.getAttribute("data-dir"));
        var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
      });
      row.addEventListener("scroll", function () { updateArrows(row); }, { passive: true });
    });
    window.addEventListener("resize", function () { updateArrows($("row-baru")); });
  }

  // ----- Semua game: filter + cari -----
  function matches(g) {
    if (activeFilter !== "semua" && !(Array.isArray(g.tags) && g.tags.indexOf(activeFilter) !== -1)) return false;
    if (activeCreator !== "semua" && creatorId(g) !== activeCreator) return false;
    if (!query) return true;
    var hay = [g.title, g.creator].concat((g.tags || []).map(categoryLabel)).join(" ").toLowerCase();
    return hay.indexOf(query) !== -1;
  }

  function renderGrid() {
    var grid = $("game-grid");
    grid.textContent = "";
    var shown = games.filter(matches);
    shown.forEach(function (g, i) { grid.appendChild(tile(g, i)); });
    if (games.length === 0) grid.appendChild(soonTile("Game pertama sedang dibuat"));

    var note = $("result-note");
    if (games.length && shown.length === 0) note.textContent = "Tidak ada game yang cocok.";
    else if (query || activeFilter !== "semua" || activeCreator !== "semua") note.textContent = shown.length + " game ditemukan.";
    else note.textContent = "";
  }

  function setFilter(id) {
    activeFilter = id;
    renderChips();
    renderSideCats();
    renderGrid();
  }

  function setCreator(id) {
    activeCreator = id;
    renderAiChips();
    renderSideAi();
    renderGrid();
  }

  function renderAiChips() {
    var box = $("ai-filters");
    box.textContent = "";
    box.appendChild(el("span", "chip-label", "AI"));
    creators.forEach(function (c) {
      var b = el("button", "chip", c.label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(c.id === activeCreator));
      b.addEventListener("click", function () { setCreator(c.id); });
      box.appendChild(b);
    });
  }

  function renderSideAi() {
    var box = $("side-ai");
    box.textContent = "";
    creators.forEach(function (c) {
      var b = el("button", "side-cat");
      b.type = "button";
      b.setAttribute("aria-pressed", String(c.id === activeCreator));
      b.appendChild(strokeIcon(c.id === "semua" ? ALL_ICON : AI_ICON));
      b.appendChild(el("span", null, c.label));
      var count = el("span", "count", String(c.count));
      count.setAttribute("aria-label", c.count + " game");
      b.appendChild(count);
      b.addEventListener("click", function () {
        setCreator(c.id);
        closeSidebar(false);
        $("semua").scrollIntoView();
      });
      box.appendChild(b);
    });
  }

  function renderChips() {
    var box = $("filters");
    box.textContent = "";
    box.appendChild(el("span", "chip-label", "Kategori"));
    categories.forEach(function (cat) {
      var b = el("button", "chip", cat.label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(cat.id === activeFilter));
      b.addEventListener("click", function () { setFilter(cat.id); });
      box.appendChild(b);
    });
  }

  function renderSideCats() {
    var box = $("side-cats");
    box.textContent = "";
    categories.forEach(function (cat) {
      var b = el("button", "side-cat");
      b.type = "button";
      b.setAttribute("aria-pressed", String(cat.id === activeFilter));
      b.appendChild(strokeIcon(CAT_ICONS[cat.id] || CAT_FALLBACK));
      b.appendChild(el("span", null, cat.label));
      b.addEventListener("click", function () {
        setFilter(cat.id);
        closeSidebar(false);
        $("semua").scrollIntoView();
      });
      box.appendChild(b);
    });
  }

  function setupSearch() {
    var input = $("search");
    input.addEventListener("input", function () {
      query = input.value.trim().toLowerCase();
      renderGrid();
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        $("semua").scrollIntoView();
      }
    });
  }

  // ----- Game acak -----
  function setupRandom() {
    var playable = games.filter(function (g) { return safeUrl(g.url); });
    $("random-game").addEventListener("click", function () {
      if (playable.length === 0) {
        $("random-note").textContent = "Game pertama sedang dibuat. Cek lagi sebentar lagi.";
        return;
      }
      var pick = playable[Math.floor(Math.random() * playable.length)];
      rememberPlay(pick);
      window.location.href = playHref(pick);
    });
  }

  // ----- Prompt -----
  function showGamePrompt() {
    var game = games.length ? pickFeatured() : null;
    if (!game || !game.prompt) {
      for (var i = games.length - 1; i >= 0; i--) if (games[i].prompt) { game = games[i]; break; }
    }
    if (game && game.prompt) {
      $("prompt-label").textContent = (game.title || "game") + " · prompt.md";
      $("prompt-text").textContent = game.prompt;
    }
  }

  function buildPrompt(idea) {
    return "Buat game browser dari ide ini: " + idea + ".\n\n" +
      "- Semua dalam satu file HTML, langsung jalan di browser tanpa setup.\n" +
      "- Mulai dari satu level pendek yang seru, dengan layar menang dan kalah.\n" +
      "- Tampilkan kontrol di layar. Dukung keyboard, dan sentuh bila memungkinkan.\n" +
      "- Pakai gambar dan suara buatan sendiri. Jangan salin karakter, logo, atau aset dari game lain.";
  }

  function setupIdea() {
    var form = $("idea-form");
    var input = $("idea-input");
    var note = $("idea-note");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var idea = input.value.trim().replace(/[.\s]+$/, "");
      if (!idea) { input.focus(); return; }
      var text = buildPrompt(idea);
      $("prompt-label").textContent = "Prompt kamu";
      $("prompt-text").textContent = text;
      var done = function () { note.textContent = "Prompt disalin. Tempel ke AI favoritmu."; };
      var fail = function () { note.textContent = "Tidak bisa menyalin otomatis. Salin dari kotak prompt."; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fail);
      } else {
        fail();
      }
    });
  }

  // ----- Sidebar (menu lipat di layar kecil) -----
  var lastFocus = null;

  function isMobile() {
    return window.matchMedia && window.matchMedia("(max-width: 960px)").matches;
  }

  function openSidebar() {
    lastFocus = document.activeElement;
    $("sidebar").classList.add("is-open");
    $("scrim").hidden = false;
    var btn = $("menu-btn");
    btn.setAttribute("aria-expanded", "true");
    btn.setAttribute("aria-label", "Tutup menu");
    var first = $("sidebar").querySelector("a, button");
    if (first) first.focus();
  }

  function closeSidebar(restoreFocus) {
    if (!$("sidebar").classList.contains("is-open")) return;
    $("sidebar").classList.remove("is-open");
    $("scrim").hidden = true;
    var btn = $("menu-btn");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "Buka menu");
    if (restoreFocus !== false && lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function setupSidebar() {
    $("menu-btn").addEventListener("click", function () {
      if ($("sidebar").classList.contains("is-open")) closeSidebar(); else openSidebar();
    });
    $("scrim").addEventListener("click", function () { closeSidebar(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeSidebar();
    });
    var links = document.querySelectorAll(".side-link");
    links.forEach(function (a) {
      a.addEventListener("click", function () {
        links.forEach(function (x) { x.classList.remove("is-active"); });
        a.classList.add("is-active");
        if (isMobile()) closeSidebar(false);
      });
    });
    window.addEventListener("resize", function () { if (!isMobile()) closeSidebar(false); });
  }

  // ----- Tema -----
  function setupTheme() {
    var root = document.documentElement;
    var toggle = $("theme-toggle");
    var metaColor = document.querySelector('meta[name="theme-color"]');
    function apply(theme) {
      root.setAttribute("data-theme", theme);
      var dark = theme === "dark";
      toggle.setAttribute("aria-label", dark ? "Ganti ke tema terang" : "Ganti ke tema gelap");
      toggle.setAttribute("title", dark ? "Tema terang" : "Tema gelap");
      if (metaColor) metaColor.setAttribute("content", dark ? "#0B0F1C" : "#F4F7FC");
    }
    apply(root.getAttribute("data-theme") === "light" ? "light" : "dark");
    toggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      apply(next);
      try { localStorage.setItem("theme", next); } catch (e) {}
    });
  }

  setupTheme();
  setupSidebar();
  renderFeatured();
  renderNewRow();
  renderRecentRow();
  renderChips();
  renderSideCats();
  renderAiChips();
  renderSideAi();
  renderGrid();
  setupArrows();
  setupSearch();
  setupRandom();
  showGamePrompt();
  setupIdea();
})();
