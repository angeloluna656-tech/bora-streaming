(function (global) {
  "use strict";

  var cfg = global.OpenPlayerConfig;
  var previewTimer = null;
  var lastContentFocusByView = Object.create(null);
  var lastOpenerEl = null;
  var lastOkTime = 0;
  var suppressOkKeyupUntil = 0;
  var lastDirMoveTime = 0;

  function isTextInput(el) {
    if (!el) return false;
    var tag = String(el.tagName || "").toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
  }

  function isSelectEl(el) {
    return !!(el && String(el.tagName || "").toUpperCase() === "SELECT");
  }

  function isLowPowerActive() {
    return !!(document.body && document.body.classList.contains("low-power-mode"));
  }

  function normalizeDirection(key, code) {
    if (key === "ArrowUp" || key === "Up" || code === 38 || code === 19) return "ArrowUp";
    if (key === "ArrowDown" || key === "Down" || code === 40 || code === 20) return "ArrowDown";
    if (key === "ArrowLeft" || key === "Left" || code === 37 || code === 21) return "ArrowLeft";
    if (key === "ArrowRight" || key === "Right" || code === 39 || code === 22) return "ArrowRight";
    return "";
  }

  function getActiveViewId() {
    var active = document.querySelector(".view-section.is-active");
    if (!active || !active.id) return "home";
    return active.id.replace(/^view-/, "");
  }

  function getActiveScopeRoot() {
    var pinModal = document.getElementById("modal-pin");
    if (pinModal && pinModal.classList.contains("is-open")) return pinModal;

    var vkb = document.getElementById("modal-vkb");
    if (vkb && vkb.classList.contains("is-open")) return vkb;

    var profiles = document.getElementById("modal-profiles");
    if (profiles && profiles.classList.contains("is-open")) return profiles;

    var cats = document.getElementById("modal-categories");
    if (cats && cats.classList.contains("is-open")) return cats;

    var addons = document.getElementById("modal-addons");
    if (addons && addons.classList.contains("is-open")) return addons;

    var detail = document.getElementById("modal-detail");
    if (detail && detail.classList.contains("is-open")) return detail;

    var player = document.getElementById("player-screen");
    if (player && player.classList.contains("is-active")) {
      var openDrawer = player.querySelector(".player-drawer.is-open");
      return openDrawer || player;
    }

    return document.getElementById("app-shell") || document.body;
  }

  function isElementVisible(el) {
    if (!el || el.disabled || el.classList.contains("hidden")) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function getFocusablesIn(container) {
    if (!container) return [];
    var nodes = Array.prototype.slice.call(container.querySelectorAll(".focusable"));
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.disabled || el.classList.contains("hidden")) continue;
      var r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        out.push({ el: el, rect: r });
      }
    }
    return out;
  }

  function getVisibleFocusables(root, excludeSidebar) {
    var selector = (root && root.id === "app-shell")
      ? (excludeSidebar
          ? ".top-bar .focusable, .view-section.is-active .focusable"
          : ".sidebar .focusable, .top-bar .focusable, .view-section.is-active .focusable")
      : ".focusable";
    var nodes = Array.prototype.slice.call(root.querySelectorAll(selector));
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.disabled || el.classList.contains("hidden")) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        out.push({ el: el, rect: rect });
      }
    }
    return out;
  }

  function syncSidebarExpandState(el) {
    var sb = document.querySelector(".sidebar");
    if (!sb) return;
    var inSidebar = !!(el && el.closest && el.closest(".sidebar"));
    sb.classList.toggle("is-expanded", inSidebar);
  }

  function setFocus(el) {
    if (!el) return;
    var prev = document.querySelectorAll(".is-focused");
    for (var i = 0; i < prev.length; i++) prev[i].classList.remove("is-focused");
    el.classList.add("is-focused");

    syncSidebarExpandState(el);

    if (el.closest && el.closest(".view-section.is-active")) {
      lastContentFocusByView[getActiveViewId()] = el;
    }

    var smooth = !isLowPowerActive();
    try {
      el.focus({ preventScroll: true });
    } catch (_) {
      try { el.focus(); } catch (__) {}
    }
    try {
      el.scrollIntoView({
        behavior: smooth ? "smooth" : "auto",
        block: "nearest",
        inline: "nearest"
      });
    } catch (_) {
      try { el.scrollIntoView(false); } catch (__) {}
    }

    if (el.dataset && el.dataset.previewId && global.OpenPlayerUI) {
      clearTimeout(previewTimer);
      var targetEl = el;
      previewTimer = setTimeout(function () {
        if (document.activeElement === targetEl || targetEl.classList.contains("is-focused")) {
          global.OpenPlayerUI.updatePreviewFromCard(targetEl);
        }
      }, smooth ? 80 : 200);
    }
  }

  function focusSidebarActive() {
    var activeNav = document.querySelector(".sidebar .nav-item.is-active") ||
      document.querySelector(".sidebar .nav-item");
    if (activeNav && isElementVisible(activeNav)) {
      setFocus(activeNav);
      return true;
    }
    return false;
  }

  function focusViewContent(viewId) {
    var vid = viewId || getActiveViewId();
    var saved = lastContentFocusByView[vid];
    if (saved && document.body.contains(saved) && isElementVisible(saved) && saved.closest("#view-" + vid)) {
      setFocus(saved);
      return true;
    }
    var viewEl = document.getElementById("view-" + vid);
    if (!viewEl) return false;

    var preferredSelectors = {
      home: ["#home-magis-ch-list .channel-row", "#home-live-fullscreen-btn", ".hub-card", "#home-rails .poster-card"],
      movies: ["#movies-grid .poster-card", "#movies-filter-bar .chip-btn"],
      series: ["#series-grid .poster-card", "#series-filter-bar .chip-btn"],
      anime: ["#anime-grid .poster-card", "#anime-filter-bar .chip-btn"],
      novels: ["#novels-grid .poster-card", "#novels-filter-bar .chip-btn"],
      live: ["#live-categories-list .live-cat-btn.is-active", "#live-categories-list .live-cat-btn", "#live-channels-list .channel-row"],
      search: ["#global-search-input", "#search-cat-chips .chip-btn", "#search-results-container .poster-card"],
      mylist: ["#mylist-fav-grid .poster-card", "#mylist-history-grid .poster-card"],
      settings: ["#set-low-power", "#set-prefer-1080p", "#view-settings .focusable"]
    };
    var list = preferredSelectors[vid] || [".focusable"];
    for (var i = 0; i < list.length; i++) {
      var cand = viewEl.querySelector(list[i]);
      if (cand && isElementVisible(cand)) {
        setFocus(cand);
        return true;
      }
    }
    var any = getFocusablesIn(viewEl);
    if (any.length) {
      setFocus(any[0].el);
      return true;
    }
    return false;
  }

  function pickNearestByX(items, targetX) {
    if (!items || !items.length) return null;
    var best = items[0].el;
    var bestDiff = Infinity;
    for (var i = 0; i < items.length; i++) {
      var cx = items[i].rect.left + items[i].rect.width / 2;
      var diff = Math.abs(cx - targetX);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = items[i].el;
      }
    }
    return best;
  }

  function handleVerticalListMove(current, listContainer, direction) {
    var items = getFocusablesIn(listContainer);
    if (!items.length) return false;
    var idx = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i].el === current) { idx = i; break; }
    }
    if (idx < 0) return false;

    if (direction === "ArrowDown") {
      if (idx + 1 < items.length) {
        setFocus(items[idx + 1].el);
        return true;
      }
      if (listContainer.id === "live-categories-list" || listContainer.id === "live-channels-list" || listContainer.classList.contains("sidebar-nav")) {
        return true;
      }
      return false;
    }
    if (direction === "ArrowUp") {
      if (idx - 1 >= 0) {
        setFocus(items[idx - 1].el);
        return true;
      }
      if (listContainer.classList.contains("sidebar-nav")) {
        return true;
      }
      return false;
    }
    return false;
  }

  function handleHorizontalRailMove(current, railTrack, direction) {
    var items = getFocusablesIn(railTrack);
    if (!items.length) return false;
    var idx = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i].el === current) { idx = i; break; }
    }
    if (idx < 0) return false;

    if (direction === "ArrowRight") {
      if (idx + 1 < items.length) {
        setFocus(items[idx + 1].el);
      }
      return true;
    }
    if (direction === "ArrowLeft") {
      if (idx - 1 >= 0) {
        setFocus(items[idx - 1].el);
        return true;
      }
      return focusSidebarActive();
    }
    if (direction === "ArrowDown" || direction === "ArrowUp") {
      var curRect = items[idx].rect;
      var curX = curRect.left + curRect.width / 2;
      var tracks = Array.prototype.slice.call(document.querySelectorAll("#home-rails .rail-track"));
      var tIdx = tracks.indexOf(railTrack);
      if (tIdx >= 0) {
        var nextTrackIdx = direction === "ArrowDown" ? tIdx + 1 : tIdx - 1;
        if (nextTrackIdx >= 0 && nextTrackIdx < tracks.length) {
          var targetItems = getFocusablesIn(tracks[nextTrackIdx]);
          var nearest = pickNearestByX(targetItems, curX);
          if (nearest) {
            setFocus(nearest);
            return true;
          }
        }
        if (direction === "ArrowUp" && tIdx === 0) {
          var hubs = document.querySelector(".hubs-row");
          if (hubs) {
            var hubNearest = pickNearestByX(getFocusablesIn(hubs), curX);
            if (hubNearest) {
              setFocus(hubNearest);
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  function handleGridMove(current, gridEl, direction, allowSidebarOnLeftEdge) {
    if ((direction === "ArrowRight" || direction === "ArrowLeft") && current && current.parentElement === gridEl) {
      var sib = direction === "ArrowRight" ? current.nextElementSibling : current.previousElementSibling;
      var curTop = current.getBoundingClientRect().top;
      if (sib && sib.classList && sib.classList.contains("focusable") && isElementVisible(sib)) {
        if (Math.abs(curTop - sib.getBoundingClientRect().top) <= 18) {
          setFocus(sib);
          return true;
        }
      }
      if (direction === "ArrowLeft" && allowSidebarOnLeftEdge) {
        return focusSidebarActive();
      }
      return true;
    }

    var items = getFocusablesIn(gridEl);
    if (!items.length) return false;

    var rows = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var placed = false;
      for (var r = 0; r < rows.length; r++) {
        if (Math.abs(rows[r][0].rect.top - it.rect.top) <= 18) {
          rows[r].push(it);
          placed = true;
          break;
        }
      }
      if (!placed) rows.push([it]);
    }
    rows.sort(function (a, b) { return a[0].rect.top - b[0].rect.top; });
    for (var rr = 0; rr < rows.length; rr++) {
      rows[rr].sort(function (a, b) { return a.rect.left - b.rect.left; });
    }

    var curRow = -1;
    var curCol = -1;
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < rows[y].length; x++) {
        if (rows[y][x].el === current) {
          curRow = y;
          curCol = x;
          break;
        }
      }
      if (curRow >= 0) break;
    }
    if (curRow < 0) return false;

    if (direction === "ArrowRight") {
      if (curCol + 1 < rows[curRow].length) {
        setFocus(rows[curRow][curCol + 1].el);
      }
      return true;
    }
    if (direction === "ArrowLeft") {
      if (curCol - 1 >= 0) {
        setFocus(rows[curRow][curCol - 1].el);
        return true;
      }
      if (allowSidebarOnLeftEdge) {
        return focusSidebarActive();
      }
      return true;
    }
    if (direction === "ArrowDown") {
      if (curRow + 1 < rows.length) {
        var nextRow = rows[curRow + 1];
        var nextCol = Math.min(curCol, nextRow.length - 1);
        setFocus(nextRow[nextCol].el);
        return true;
      }
      return false;
    }
    if (direction === "ArrowUp") {
      if (curRow - 1 >= 0) {
        var prevRow = rows[curRow - 1];
        var prevCol = Math.min(curCol, prevRow.length - 1);
        setFocus(prevRow[prevCol].el);
        return true;
      }
      return false;
    }
    return false;
  }

  function moveSpatial(direction) {
    var root = getActiveScopeRoot();
    var isShellScope = !!(root && (root.id === "app-shell" || root === document.body));
    var current = document.activeElement;

    if (!current || !current.classList || !current.classList.contains("focusable") || !root.contains(current) || !isElementVisible(current)) {
      if (isShellScope && focusViewContent()) return;
      var firstList = getVisibleFocusables(root, false);
      if (firstList.length) setFocus(firstList[0].el);
      return;
    }

    // 1. Sidebar dedicated navigation
    var sidebarNav = current.closest ? current.closest(".sidebar-nav") : null;
    if (sidebarNav && isShellScope) {
      if (direction === "ArrowUp" || direction === "ArrowDown") {
        handleVerticalListMove(current, sidebarNav, direction);
        return;
      }
      if (direction === "ArrowRight") {
        focusViewContent();
        return;
      }
      if (direction === "ArrowLeft") {
        return;
      }
    }

    // 2. Live TV 3-panel dedicated navigation
    if (isShellScope && getActiveViewId() === "live") {
      var catsList = current.closest ? current.closest("#live-categories-list") : null;
      if (catsList) {
        if (direction === "ArrowUp" || direction === "ArrowDown") {
          handleVerticalListMove(current, catsList, direction);
          return;
        }
        if (direction === "ArrowRight") {
          var firstCh = document.querySelector("#live-channels-list .channel-row.is-playing") ||
            document.querySelector("#live-channels-list .channel-row");
          if (firstCh && isElementVisible(firstCh)) { setFocus(firstCh); return; }
        }
        if (direction === "ArrowLeft") {
          focusSidebarActive();
          return;
        }
      }

      var chList = current.closest ? current.closest("#live-channels-list") : null;
      if (chList) {
        if (direction === "ArrowUp" || direction === "ArrowDown") {
          if (handleVerticalListMove(current, chList, direction)) return;
        }
        if (direction === "ArrowLeft") {
          var activeCat = document.querySelector("#live-categories-list .live-cat-btn.is-active") ||
            document.querySelector("#live-categories-list .live-cat-btn");
          if (activeCat && isElementVisible(activeCat)) { setFocus(activeCat); return; }
        }
        if (direction === "ArrowRight") {
          var fsBtn = document.getElementById("mini-fullscreen-btn");
          if (fsBtn && isElementVisible(fsBtn)) { setFocus(fsBtn); return; }
        }
      }

      var miniPanel = current.closest ? current.closest(".mini-player-panel") : null;
      if (miniPanel && direction === "ArrowLeft") {
        var playCh = document.querySelector("#live-channels-list .channel-row.is-playing") ||
          document.querySelector("#live-channels-list .channel-row");
        if (playCh && isElementVisible(playCh)) { setFocus(playCh); return; }
      }
    }

    // 3. Home Live Channels vertical list
    var homeChList = current.closest ? current.closest("#home-magis-ch-list") : null;
    if (homeChList && isShellScope) {
      if (direction === "ArrowUp" || direction === "ArrowDown") {
        if (handleVerticalListMove(current, homeChList, direction)) return;
      }
      if (direction === "ArrowLeft") {
        var homeFs = document.getElementById("home-live-fullscreen-btn");
        if (homeFs && isElementVisible(homeFs)) { setFocus(homeFs); return; }
      }
      if (direction === "ArrowRight") {
        return;
      }
    }

    // 4. Horizontal carousels (.rail-track)
    var railTrack = current.closest ? current.closest(".rail-track") : null;
    if (railTrack) {
      if (handleHorizontalRailMove(current, railTrack, direction)) return;
    }

    // 5. Regular grids (.poster-grid, .hubs-row, .episodes-list, etc.)
    var gridEl = current.closest
      ? current.closest(".poster-grid, .hubs-row, .episodes-list, .cat-modal-grid, .profile-grid, .home-cat-grid, .vkb-grid")
      : null;
    if (gridEl) {
      var allowSidebar = isShellScope && !gridEl.classList.contains("home-cat-grid");
      if (handleGridMove(current, gridEl, direction, allowSidebar)) return;
    }

    // 6. Filter bars & horizontal button rows
    var hRow = current.closest
      ? current.closest(".filter-bar, .season-tabs, .hero-actions, .detail-actions, .mini-controls, .home-live-bar-actions")
      : null;
    if (hRow && (direction === "ArrowLeft" || direction === "ArrowRight")) {
      if (handleGridMove(current, hRow, direction, isShellScope && !hRow.classList.contains("home-live-bar-actions"))) {
        return;
      }
    }

    // 7. Geometric fallback (STRICTLY excluding .sidebar)
    var candidates = getVisibleFocusables(root, isShellScope);
    if (!candidates.length) return;

    var curRect = current.getBoundingClientRect();
    var cx = curRect.left + curRect.width / 2;
    var cy = curRect.top + curRect.height / 2;

    var best = null;
    var bestScore = Infinity;

    for (var j = 0; j < candidates.length; j++) {
      var item = candidates[j];
      if (item.el === current) continue;
      var r = item.rect;
      var tx = r.left + r.width / 2;
      var ty = r.top + r.height / 2;
      var dx = tx - cx;
      var dy = ty - cy;

      var valid = false;
      var primary = 0;
      var secondary = 0;

      if (direction === "ArrowRight" && dx > 10) {
        valid = true; primary = dx; secondary = Math.abs(dy);
      } else if (direction === "ArrowLeft" && dx < -10) {
        valid = true; primary = -dx; secondary = Math.abs(dy);
      } else if (direction === "ArrowDown" && dy > 10) {
        valid = true; primary = dy; secondary = Math.abs(dx);
      } else if (direction === "ArrowUp" && dy < -10) {
        valid = true; primary = -dy; secondary = Math.abs(dx);
      }

      if (!valid) continue;
      var score = primary + secondary * 2.8;
      if (score < bestScore) {
        bestScore = score;
        best = item.el;
      }
    }

    if (best) {
      setFocus(best);
      return;
    }

    if (direction === "ArrowLeft" && isShellScope) {
      focusSidebarActive();
    }
  }

  function rememberOpener() {
    if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("focusable")) {
      lastOpenerEl = document.activeElement;
    }
  }

  function restoreOpenerFocus() {
    if (lastOpenerEl && document.body.contains(lastOpenerEl) && isElementVisible(lastOpenerEl)) {
      var target = lastOpenerEl;
      lastOpenerEl = null;
      setFocus(target);
      return;
    }
    focusViewContent();
  }

  function handleBackAction() {
    var pinModal = document.getElementById("modal-pin");
    if (pinModal && pinModal.classList.contains("is-open")) {
      pinModal.classList.remove("is-open");
      restoreOpenerFocus();
      return true;
    }
    var vkb = document.getElementById("modal-vkb");
    if (vkb && vkb.classList.contains("is-open")) {
      vkb.classList.remove("is-open");
      restoreOpenerFocus();
      return true;
    }
    var profiles = document.getElementById("modal-profiles");
    if (profiles && profiles.classList.contains("is-open")) {
      profiles.classList.remove("is-open");
      restoreOpenerFocus();
      return true;
    }
    var cats = document.getElementById("modal-categories");
    if (cats && cats.classList.contains("is-open")) {
      cats.classList.remove("is-open");
      restoreOpenerFocus();
      return true;
    }
    var addons = document.getElementById("modal-addons");
    if (addons && addons.classList.contains("is-open")) {
      addons.classList.remove("is-open");
      restoreOpenerFocus();
      return true;
    }
    var detail = document.getElementById("modal-detail");
    if (detail && detail.classList.contains("is-open")) {
      if (global.OpenPlayerUI && global.OpenPlayerUI.closeDetailModal) {
        global.OpenPlayerUI.closeDetailModal();
      } else {
        detail.classList.remove("is-open");
        restoreOpenerFocus();
      }
      return true;
    }
    var eng = global.OpenPlayerEngine;
    if (eng && eng.isPlayerActive()) {
      if (eng.isAnyDrawerOpen()) {
        eng.closeDrawers();
      } else {
        eng.closePlayer();
      }
      return true;
    }
    var topWrap = document.getElementById("topbar-search-wrap");
    if (topWrap && topWrap.classList.contains("is-open")) {
      topWrap.classList.remove("is-open");
      var topIn = document.getElementById("topbar-search-input");
      if (topIn) topIn.blur();
      focusViewContent();
      return true;
    }

    var homeView = document.getElementById("view-home");
    var onHome = homeView && homeView.classList.contains("is-active");
    if (!onHome && global.OpenPlayerUI) {
      global.OpenPlayerUI.navigateTo("home");
      return true;
    }

    var cur = document.activeElement;
    if (onHome && (!cur || !cur.closest || !cur.closest(".sidebar"))) {
      if (focusSidebarActive()) return true;
    }
    return false;
  }

  function isBackKey(key, code) {
    return key === "Escape" || key === "Backspace" || key === "BrowserBack" || key === "GoBack" ||
      code === cfg.KEY_CODES.BACK_WEBOS || code === cfg.KEY_CODES.BACK_TIZEN || code === cfg.KEY_CODES.ANDROID_BACK;
  }

  function isOkKey(key, code) {
    return key === "Enter" || key === "Select" || key === "Accept" || code === cfg.KEY_CODES.DPAD_CENTER;
  }

  function ensureInitialFocus() {
    var root = getActiveScopeRoot();
    var cur = document.activeElement;
    if (cur && cur !== document.body && cur.classList && cur.classList.contains("focusable") && root.contains(cur) && isElementVisible(cur)) {
      return;
    }
    if (root && root.id === "app-shell" && focusViewContent()) {
      return;
    }
    var list = getVisibleFocusables(root, false);
    if (list.length) setFocus(list[0].el);
  }

  function installGoogleTvHistoryGuard() {
    if (global.__OPENPLAYER_APK__ || (global.navigator && /OpenPlayerTV-APK/i.test(global.navigator.userAgent || ""))) {
      return;
    }
    if (!global.history || typeof global.history.pushState !== "function") return;
    try {
      global.history.replaceState({ openPlayerRoot: true }, "", global.location.href);
      global.history.pushState({ openPlayerGuard: true }, "", global.location.href);
      global.addEventListener("popstate", function () {
        handleBackAction();
        try {
          global.history.pushState({ openPlayerGuard: true }, "", global.location.href);
        } catch (_) {}
      });
    } catch (_) {}
  }

  function init() {
    installGoogleTvHistoryGuard();

    document.addEventListener("keydown", function (ev) {
      var key = ev.key;
      var code = ev.keyCode || ev.which;
      var dir = normalizeDirection(key, code);
      var typing = isTextInput(ev.target);
      var inSelect = isSelectEl(ev.target);

      if (dir && document.body) {
        document.body.classList.add("tv-remote-active");
      }

      if (typing) {
        if (key === "Escape" || key === "BrowserBack" || code === cfg.KEY_CODES.ANDROID_BACK) {
          ev.target.blur();
          ev.preventDefault();
          return;
        }
        if (dir === "ArrowDown" || dir === "ArrowUp") {
          ev.preventDefault();
          ev.target.blur();
          moveSpatial(dir);
          return;
        }
        return;
      }

      if (inSelect) {
        if (isBackKey(key, code)) {
          ev.target.blur();
          ev.preventDefault();
          return;
        }
        if (dir === "ArrowLeft" || dir === "ArrowRight" || dir === "ArrowDown" || dir === "ArrowUp") {
          ev.preventDefault();
          moveSpatial(dir);
          return;
        }
      }

      var eng = global.OpenPlayerEngine;
      var inPlayer = eng && eng.isPlayerActive();

      if (isBackKey(key, code)) {
        ev.preventDefault();
        handleBackAction();
        return;
      }

      if (key === "/") {
        ev.preventDefault();
        var topWrap = document.getElementById("topbar-search-wrap");
        var topIn = document.getElementById("topbar-search-input");
        if (topWrap && topIn) {
          topWrap.classList.add("is-open");
          topIn.focus();
        } else if (global.OpenPlayerUI) {
          global.OpenPlayerUI.navigateTo("search");
          var sIn = document.getElementById("global-search-input");
          if (sIn) sIn.focus();
        }
        return;
      }

      if (/^[0-9]$/.test(key) && eng) {
        var homeV = document.getElementById("view-home");
        var liveV = document.getElementById("view-live");
        var onLiveContext = inPlayer || (homeV && homeV.classList.contains("is-active")) || (liveV && liveV.classList.contains("is-active"));
        if (onLiveContext && !document.querySelector(".modal-overlay.is-open")) {
          ev.preventDefault();
          eng.inputChannelDigit(key);
          return;
        }
      }

      if (inPlayer && !eng.isAnyDrawerOpen()) {
        var inIframe = !!(eng.isIframeMode && eng.isIframeMode());
        var activeEl = document.activeElement;
        var inOsd = !!(activeEl && activeEl.closest && activeEl.closest(".player-osd-top, .player-osd-bottom"));
        if (inIframe && !inOsd) {
          if (dir === "ArrowUp") {
            ev.preventDefault();
            var scr = document.getElementById("player-screen");
            if (scr) scr.classList.remove("is-osd-hidden");
            var backBtn = document.getElementById("player-btn-back");
            if (backBtn) setFocus(backBtn);
            return;
          }
          if (key === " ") {
            return;
          }
          if (isOkKey(key, code) && !(activeEl && activeEl.classList && activeEl.classList.contains("focusable"))) {
            if (global.OpenPlayerAndroid && typeof global.OpenPlayerAndroid.triggerEmbedAutoPlay === "function") {
              ev.preventDefault();
              ev.stopPropagation();
              try { global.OpenPlayerAndroid.triggerEmbedAutoPlay(); } catch (_) {}
              return;
            }
          }
        }
        var lower = String(key || "").toLowerCase();
        if (lower === "a") { ev.preventDefault(); eng.toggleDrawer("audio"); return; }
        if (lower === "c") { ev.preventDefault(); eng.toggleSubtitles(); return; }
        if (lower === "e") { ev.preventDefault(); eng.toggleDrawer("episodes"); return; }
        if (lower === "g") { ev.preventDefault(); eng.toggleDrawer("guide"); return; }
        if (lower === "n" || key === "MediaTrackNext" || code === cfg.KEY_CODES.MEDIA_NEXT) {
          ev.preventDefault();
          eng.playEpisodeStep(1);
          eng.zapChannel(1);
          return;
        }
        if (key === "MediaTrackPrevious" || code === cfg.KEY_CODES.MEDIA_PREV) {
          ev.preventDefault();
          eng.playEpisodeStep(-1);
          eng.zapChannel(-1);
          return;
        }
        if (lower === "f" || key === "F11") { ev.preventDefault(); eng.toggleFullscreen(); return; }
        if (key === " " || key === "MediaPlayPause" || key === "MediaPlay" || key === "MediaPause" ||
          code === cfg.KEY_CODES.PLAY || code === cfg.KEY_CODES.PAUSE || code === cfg.KEY_CODES.MEDIA_PLAY_PAUSE) {
          ev.preventDefault(); eng.togglePlayPause(); return;
        }
        if (key === "PageUp" || key === "ChannelUp" || code === cfg.KEY_CODES.CH_UP) { ev.preventDefault(); eng.zapChannel(1); return; }
        if (key === "PageDown" || key === "ChannelDown" || code === cfg.KEY_CODES.CH_DOWN) { ev.preventDefault(); eng.zapChannel(-1); return; }
        if (key === "MediaRewind" || code === cfg.KEY_CODES.MEDIA_RW) { ev.preventDefault(); eng.seekRelative(-10); return; }
        if (key === "MediaFastForward" || code === cfg.KEY_CODES.MEDIA_FF) { ev.preventDefault(); eng.seekRelative(10); return; }
        if (!inIframe && dir === "ArrowLeft" && !inOsd) {
          ev.preventDefault(); eng.seekRelative(-10); return;
        }
        if (!inIframe && dir === "ArrowRight" && !inOsd) {
          ev.preventDefault(); eng.seekRelative(10); return;
        }
      }

      if (dir) {
        ev.preventDefault();
        var dirNow = Date.now();
        var minRepeatMs = isLowPowerActive() ? 80 : 65;
        if (ev.repeat && (dirNow - lastDirMoveTime < minRepeatMs)) {
          return;
        }
        lastDirMoveTime = dirNow;
        moveSpatial(dir);
        return;
      }

      if (isOkKey(key, code)) {
        if (ev.repeat) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        var now = Date.now();
        if (now - lastOkTime < 180) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        lastOkTime = now;
        suppressOkKeyupUntil = now + 260;
        var cur = document.activeElement;
        if (cur && cur.classList && cur.classList.contains("focusable") && cur.tagName !== "INPUT") {
          ev.preventDefault();
          ev.stopPropagation();
          cur.click();
        }
      }
    });

    document.addEventListener("keyup", function (ev) {
      var key = ev.key;
      var code = ev.keyCode || ev.which;
      if (!isTextInput(ev.target) && isOkKey(key, code) && Date.now() < suppressOkKeyupUntil) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    }, true);
  }

  global.OpenPlayerAndroidBack = function () {
    return handleBackAction() ? "handled" : "exit";
  };

  global.OpenPlayerNav = {
    init: init,
    setFocus: setFocus,
    ensureInitialFocus: ensureInitialFocus,
    focusViewContent: focusViewContent,
    focusSidebarActive: focusSidebarActive,
    rememberOpener: rememberOpener,
    restoreOpenerFocus: restoreOpenerFocus,
    handleBackAction: handleBackAction
  };
})(window);
