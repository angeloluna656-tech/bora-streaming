(function (global) {
  "use strict";

  var cfg = global.OpenPlayerConfig;

  function isTextInput(el) {
    if (!el) return false;
    var tag = String(el.tagName || "").toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  function getActiveScopeRoot() {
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

  var previewTimer = null;

  function isLowPowerActive() {
    return !!(document.body && document.body.classList.contains("low-power-mode"));
  }

  function getVisibleFocusables(root) {
    var selector = (root && root.id === "app-shell")
      ? ".sidebar .focusable, .top-bar .focusable, .view-section.is-active .focusable"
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

  function setFocus(el) {
    if (!el) return;
    document.querySelectorAll(".is-focused").forEach(function (n) { n.classList.remove("is-focused"); });
    el.classList.add("is-focused");
    var smooth = !isLowPowerActive();
    try {
      el.focus({ preventScroll: !smooth });
      el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest", inline: "nearest" });
    } catch (_) {
      try { el.focus(); } catch (__) {}
    }
    if (el.dataset && el.dataset.previewId && global.OpenPlayerUI) {
      clearTimeout(previewTimer);
      var targetEl = el;
      previewTimer = setTimeout(function () {
        if (document.activeElement === targetEl || targetEl.classList.contains("is-focused")) {
          global.OpenPlayerUI.updatePreviewFromCard(targetEl);
        }
      }, smooth ? 60 : 180);
    }
  }

  function moveSpatial(direction) {
    var root = getActiveScopeRoot();
    var candidates = getVisibleFocusables(root);
    if (!candidates.length) return;

    var current = document.activeElement;
    var curEntry = null;
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].el === current) {
        curEntry = candidates[i];
        break;
      }
    }
    if (!curEntry) {
      setFocus(candidates[0].el);
      return;
    }

    var curRect = curEntry.rect;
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

      if (direction === "ArrowRight" && dx > 8) {
        valid = true; primary = dx; secondary = Math.abs(dy);
      } else if (direction === "ArrowLeft" && dx < -8) {
        valid = true; primary = -dx; secondary = Math.abs(dy);
      } else if (direction === "ArrowDown" && dy > 8) {
        valid = true; primary = dy; secondary = Math.abs(dx);
      } else if (direction === "ArrowUp" && dy < -8) {
        valid = true; primary = -dy; secondary = Math.abs(dx);
      }

      if (!valid) continue;
      var score = primary + secondary * 2.4;
      if (score < bestScore) {
        bestScore = score;
        best = item.el;
      }
    }

    if (best) {
      setFocus(best);
    }
  }

  function handleBackAction() {
    var vkb = document.getElementById("modal-vkb");
    if (vkb && vkb.classList.contains("is-open")) {
      vkb.classList.remove("is-open");
      return true;
    }
    var profiles = document.getElementById("modal-profiles");
    if (profiles && profiles.classList.contains("is-open")) {
      profiles.classList.remove("is-open");
      return true;
    }
    var cats = document.getElementById("modal-categories");
    if (cats && cats.classList.contains("is-open")) {
      cats.classList.remove("is-open");
      return true;
    }
    var addons = document.getElementById("modal-addons");
    if (addons && addons.classList.contains("is-open")) {
      addons.classList.remove("is-open");
      return true;
    }
    var detail = document.getElementById("modal-detail");
    if (detail && detail.classList.contains("is-open")) {
      if (global.OpenPlayerUI && global.OpenPlayerUI.closeDetailModal) {
        global.OpenPlayerUI.closeDetailModal();
      } else {
        detail.classList.remove("is-open");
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
      return true;
    }
    var homeView = document.getElementById("view-home");
    var onHome = homeView && homeView.classList.contains("is-active");
    if (!onHome && global.OpenPlayerUI) {
      global.OpenPlayerUI.navigateTo("home");
      return true;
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
    if (cur && cur !== document.body && cur.classList && cur.classList.contains("focusable") && root.contains(cur)) {
      return;
    }
    var list = getVisibleFocusables(root);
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
      var typing = isTextInput(ev.target);

      if (typing) {
        if (key === "Escape" || key === "BrowserBack" || code === cfg.KEY_CODES.ANDROID_BACK) {
          ev.target.blur();
          ev.preventDefault();
        }
        return;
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
        if (key === "ArrowLeft" && (!document.activeElement || !document.activeElement.closest(".player-osd-actions, .vod-controls-group"))) {
          ev.preventDefault(); eng.seekRelative(-10); return;
        }
        if (key === "ArrowRight" && (!document.activeElement || !document.activeElement.closest(".player-osd-actions, .vod-controls-group"))) {
          ev.preventDefault(); eng.seekRelative(10); return;
        }
      }

      if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
        ev.preventDefault();
        moveSpatial(key);
        return;
      }

      if (isOkKey(key, code)) {
        var cur = document.activeElement;
        if (cur && cur.classList.contains("focusable") && cur.tagName !== "INPUT") {
          ev.preventDefault();
          cur.click();
        }
      }
    });
  }

  global.OpenPlayerAndroidBack = function () {
    return handleBackAction() ? "handled" : "exit";
  };

  global.OpenPlayerNav = {
    init: init,
    setFocus: setFocus,
    ensureInitialFocus: ensureInitialFocus,
    handleBackAction: handleBackAction
  };
})(window);
