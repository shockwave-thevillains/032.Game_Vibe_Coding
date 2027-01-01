/* Halaman pemain: memuat satu game dalam bingkai, dengan tombol layar penuh. */
(function () {
  "use strict";

  var games = Array.isArray(window.GAMES) ? window.GAMES : [];
  var categories = Array.isArray(window.CATEGORIES) ? window.CATEGORIES : [];
  var RECENT_KEY = "recentGames";
  var SCROLL_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Spacebar", "PageUp", "PageDown", "Home", "End"];
  var $ = function (id) { return document.getElementById(id); };

  function safeUrl(url) {
    if (typeof url !== "string" || url.trim() === "") return null;
    var t = url.trim();
    if (/^https?:\/\//i.test(t)) return t;
    if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return null;
    return t;
  }

  function el(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function gameKey(g) { return g.slug || g.url || g.title; }
  function playHref(g) { return "play.html?g=" + encodeURIComponent(gameKey(g)); }
  function playable(g) { return !!safeUrl(g.url); }

  function categoryLabel(id) {
    for (var i = 0; i < categories.length; i++) if (categories[i].id === id) return categories[i].label;
    return null;
  }

  function rememberPlay(game) {
    var key = gameKey(game);
    var list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch (e) {}
    if (!Array.isArray(list)) list = [];
    list = list.filter(function (k) { return k !== key; });
    list.unshift(key);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8))); } catch (e) {}
  }

  function findGame() {
    var id = new URLSearchParams(window.location.search).get("g");
    if (!id) return null;
    for (var i = 0; i < games.length; i++) if (gameKey(games[i]) === id) return games[i];
    return null;
  }

  // ----- Tema (sama dengan beranda) -----
  function setupTheme() {
    var root = document.documentElement;
    var toggle = $("theme-toggle");
    var meta = document.querySelector('meta[name="theme-color"]');
    function apply(theme) {
      root.setAttribute("data-theme", theme);
      var dark = theme === "dark";
      toggle.setAttribute("aria-label", dark ? "Ganti ke tema terang" : "Ganti ke tema gelap");
      toggle.setAttribute("title", dark ? "Tema terang" : "Tema gelap");
      if (meta) meta.setAttribute("content", dark ? "#0B0F1C" : "#F4F7FC");
    }
    apply(root.getAttribute("data-theme") === "light" ? "light" : "dark");
    toggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      apply(next);
      try { localStorage.setItem("theme", next); } catch (e) {}
    });
  }

  // ----- Bingkai game -----
  var stage = $("stage");
  var frame = null;

  // Game dimuat dengan ?embed=1 supaya game bisa tahu ia tampil di bingkai portal
  // (misalnya menyembunyikan header sendiri dan membuat area main memenuhi jendela).
  function embedUrl(game) {
    var url = safeUrl(game.url);
    var hashAt = url.indexOf("#");
    var hash = hashAt === -1 ? "" : url.slice(hashAt);
    var base = hashAt === -1 ? url : url.slice(0, hashAt);
    return base + (base.indexOf("?") === -1 ? "?" : "&") + "embed=1" + hash;
  }

  function mountFrame(game) {
    frame = el("iframe", "game-frame");
    frame.src = embedUrl(game);
    frame.title = "Game " + (game.title || "");
    frame.setAttribute("allow", "fullscreen; gamepad; autoplay");
    frame.setAttribute("allowfullscreen", "");
    frame.addEventListener("load", onFrameLoad);
    stage.insertBefore(frame, stage.firstChild);
  }

  // Game ada di domain yang sama, jadi halaman ini bisa membantu:
  // cegah tombol panah/spasi ikut menggulir halaman, dan teruskan Esc untuk keluar mode maksimal.
  function onFrameLoad() {
    try {
      var win = frame.contentWindow;
      win.addEventListener("keydown", function (e) {
        var t = e.target;
        var typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
        if (!typing && SCROLL_KEYS.indexOf(e.key) !== -1) e.preventDefault();
        if (e.key === "Escape" && stage.classList.contains("is-max")) exitMax();
      });
      win.focus();
    } catch (e) {
      // Game dari domain lain: tidak bisa dijangkau, cukup fokuskan bingkainya.
      frame.focus();
    }
  }

  function focusGame() {
    if (!frame) return;
    try { frame.contentWindow.focus(); } catch (e) { frame.focus(); }
  }

  // ----- Layar penuh -----
  var fsButton = $("btn-fullscreen");
  var fsLabel = fsButton.querySelector("span");

  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }

  function canNativeFullscreen() {
    return !!(stage.requestFullscreen || stage.webkitRequestFullscreen) &&
      (document.fullscreenEnabled || document.webkitFullscreenEnabled);
  }

  function enterMax() {
    // Cadangan untuk browser tanpa Fullscreen API (mis. Safari di iPhone): penuhi jendela.
    stage.classList.add("is-max");
    document.body.classList.add("no-scroll");
    $("stage-close").hidden = false;
    syncFsButton();
    focusGame();
  }

  function exitMax() {
    stage.classList.remove("is-max");
    document.body.classList.remove("no-scroll");
    $("stage-close").hidden = true;
    syncFsButton();
    fsButton.focus();
  }

  function isFull() { return !!fsElement() || stage.classList.contains("is-max"); }

  function syncFsButton() {
    var full = isFull();
    fsLabel.textContent = full ? "Keluar layar penuh" : "Layar penuh";
    fsButton.setAttribute("aria-pressed", String(full));
  }

  function toggleFullscreen() {
    if (fsElement()) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    if (stage.classList.contains("is-max")) { exitMax(); return; }
    if (canNativeFullscreen()) {
      var req = stage.requestFullscreen || stage.webkitRequestFullscreen;
      var result = req.call(stage);
      if (result && typeof result.then === "function") {
        result.then(focusGame, enterMax);
      } else {
        focusGame();
      }
    } else {
      enterMax();
    }
  }

  function setupFullscreen() {
    fsButton.addEventListener("click", toggleFullscreen);
    $("stage-close").addEventListener("click", exitMax);
    document.addEventListener("fullscreenchange", syncFsButton);
    document.addEventListener("webkitfullscreenchange", syncFsButton);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && stage.classList.contains("is-max")) exitMax();
      if ((e.key === "f" || e.key === "F") && e.target === document.body) toggleFullscreen();
    });
  }

  // ----- Info dan daftar game lain -----
  function renderInfo(game) {
    document.title = (game.title || "Game") + " · Game Vibe Coding";
    $("game-title").textContent = game.title || "Tanpa judul";
    $("game-creator").textContent = game.creator ? "Dibuat oleh " + String(game.creator) : "";

    var tags = $("game-tags");
    tags.textContent = "";
    var names = (Array.isArray(game.tags) ? game.tags : []).map(categoryLabel).filter(Boolean);
    if (game.needsKeyboard) names.push("Butuh keyboard");
    names.forEach(function (n) { tags.appendChild(el("li", null, n)); });
    tags.hidden = names.length === 0;

    $("game-hint").textContent = game.needsKeyboard
      ? "Klik game dulu supaya keyboard aktif. Tekan Esc untuk keluar dari layar penuh."
      : "Ketuk atau klik game untuk mulai. Tekan Esc untuk keluar dari layar penuh.";

    var link = $("btn-newtab");
    link.href = safeUrl(game.url);

    if (game.prompt) {
      $("game-prompt-text").textContent = game.prompt;
      $("game-prompt").hidden = false;
    }

    $("btn-reload").addEventListener("click", function () {
      if (!frame) return;
      frame.src = embedUrl(game);
    });
  }

  function nextTile(g) {
    var a = el("a", "tile");
    a.href = playHref(g);
    var src = safeUrl(g.thumb);
    if (src) {
      var img = el("img");
      img.src = src;
      img.alt = "";
      img.loading = "lazy";
      a.appendChild(img);
    }
    if (g.isNew) a.appendChild(el("span", "badge", "Baru"));
    var cap = el("span", "tile-caption");
    cap.appendChild(el("span", "tile-title", g.title || "Tanpa judul"));
    if (g.creator) cap.appendChild(el("span", "tile-creator", String(g.creator)));
    a.appendChild(cap);
    return a;
  }

  function renderNext(current) {
    var box = $("next-grid");
    box.textContent = "";
    var others = games.filter(function (g) { return g !== current && playable(g); }).reverse();
    others.forEach(function (g) { box.appendChild(nextTile(g)); });
    if (others.length === 0) box.appendChild(el("p", "player-hint", "Belum ada game lain."));
  }

  function setupRandom(current) {
    $("random-game").addEventListener("click", function () {
      var pool = games.filter(function (g) { return g !== current && playable(g); });
      if (pool.length === 0) pool = games.filter(playable);
      if (pool.length === 0) return;
      window.location.href = playHref(pool[Math.floor(Math.random() * pool.length)]);
    });
  }

  function renderMissing() {
    document.title = "Game tidak ditemukan · Game Vibe Coding";
    $("game-title").textContent = "Game tidak ditemukan";
    $("game-hint").textContent = "Tautan ini tidak cocok dengan game mana pun. Pilih game dari daftar di samping atau kembali ke beranda.";
    $("btn-fullscreen").hidden = true;
    $("btn-reload").hidden = true;
    $("btn-newtab").hidden = true;
    stage.classList.add("is-empty");
  }

  setupTheme();
  var game = findGame();
  if (game && playable(game)) {
    rememberPlay(game);
    mountFrame(game);
    renderInfo(game);
    setupFullscreen();
  } else {
    renderMissing();
  }
  renderNext(game);
  setupRandom(game);
})();
