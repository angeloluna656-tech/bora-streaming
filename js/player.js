(function (global) {
  "use strict";

  var cfg = global.OpenPlayerConfig;
  var store = global.OpenPlayerStorage;

  var hlsMain = null;
  var mpegtsMain = null;
  var hlsMini = null;
  var mpegtsMini = null;
  var hlsHome = null;
  var mpegtsHome = null;

  var homeFallbackTimer = null;
  var homeChannelList = [];
  var homeChannelIdx = 0;
  var homeUserUnmuted = false;

  var osdTimer = null;
  var upNextTimer = null;
  var upNextCountdown = 0;
  var zapBannerTimer = null;
  var embedLoadToken = 0;

  var currentSession = null;
  var currentSubBlobUrl = null;
  var activeLiveChannel = null;
  var activeLiveList = null;
  var previousLiveChannel = null;
  var previousLiveList = null;
  var sleepTimerTimeout = null;
  var sleepTimerTick = null;
  var sleepEndsAt = 0;
  var channelDigitBuffer = "";
  var channelDigitTimer = null;

  function els() {
    return {
      screen: document.getElementById("player-screen"),
      video: document.getElementById("player-video"),
      iframe: document.getElementById("player-iframe"),
      title: document.getElementById("player-osd-title"),
      sub: document.getElementById("player-osd-sub"),
      osdBottom: document.getElementById("player-osd-bottom"),
      seekTrack: document.getElementById("seek-track"),
      seekFill: document.getElementById("seek-fill"),
      timeCur: document.getElementById("seek-time-current"),
      timeTot: document.getElementById("seek-time-total"),
      btnPlayPause: document.getElementById("player-btn-playpause"),
      btnPrevEp: document.getElementById("player-btn-prevep"),
      btnNextEp: document.getElementById("player-btn-nextep"),
      btnEpisodes: document.getElementById("player-btn-episodes"),
      btnAudio: document.getElementById("player-btn-audio"),
      btnCC: document.getElementById("player-btn-cc"),
      btnGuide: document.getElementById("player-btn-guide"),
      btnChPrev: document.getElementById("player-btn-chprev"),
      btnChNext: document.getElementById("player-btn-chnext"),
      btnAspect: document.getElementById("player-btn-aspect"),
      subOverlay: document.getElementById("subtitle-overlay"),
      subCueText: document.getElementById("subtitle-cue-text"),
      upNextCard: document.getElementById("upnext-card"),
      upNextTitle: document.getElementById("upnext-title"),
      upNextPlay: document.getElementById("upnext-play-btn"),
      upNextCancel: document.getElementById("upnext-cancel-btn"),
      zapBanner: document.getElementById("zap-banner"),
      zapBannerText: document.getElementById("zap-banner-text"),
      drawerAudio: document.getElementById("drawer-audio"),
      drawerEpisodes: document.getElementById("drawer-episodes"),
      drawerGuide: document.getElementById("drawer-guide"),
      miniVideo: document.getElementById("mini-player-video"),
      miniIframe: document.getElementById("mini-player-iframe"),
      miniPlaceholder: document.getElementById("mini-player-placeholder"),
      homeVideo: document.getElementById("home-live-video"),
      homeIframe: document.getElementById("home-live-iframe"),
      homeStatus: document.getElementById("home-live-status"),
      homeMuteBtn: document.getElementById("home-live-unmute-btn"),
      homeSignalBadge: document.getElementById("home-live-signal-badge"),
      miniSignalBadge: document.getElementById("mini-signal-badge"),
      qualityBadge: document.getElementById("player-quality-badge"),
      btnServer: document.getElementById("player-btn-server"),
      osdHoverZone: document.getElementById("player-osd-hover-zone"),
      btnPrevCh: document.getElementById("player-btn-prevch"),
      btnSleep: document.getElementById("player-btn-sleep")
    };
  }

  var vendorLoadState = {};
  function loadVendorScript(globalKey, src, cb) {
    if (global[globalKey]) {
      if (typeof cb === "function") cb();
      return;
    }
    var st = vendorLoadState[globalKey];
    if (!st) {
      st = { loading: false, waiters: [] };
      vendorLoadState[globalKey] = st;
    }
    if (typeof cb === "function") st.waiters.push(cb);
    if (st.loading) return;
    st.loading = true;
    var s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = s.onerror = function () {
      st.loading = false;
      var q = st.waiters.splice(0, st.waiters.length);
      for (var i = 0; i < q.length; i++) {
        try { q[i](); } catch (_) {}
      }
    };
    (document.head || document.documentElement).appendChild(s);
  }

  function ensureHlsLoaded(cb) {
    loadVendorScript("Hls", "vendor/hls.min.js", cb);
  }

  function ensureMpegtsLoaded(cb) {
    loadVendorScript("mpegts", "vendor/mpegts.js", cb);
  }

  function playMpegtsStream(videoEl, url, isLive, unmuteBtn, startMuted, onCreated) {
    ensureMpegtsLoaded(function () {
      if (!videoEl || videoEl.classList.contains("hidden")) return;
      if (global.mpegts && global.mpegts.isSupported()) {
        var inst = global.mpegts.createPlayer({ type: "mpegts", isLive: !!isLive, url: toProxyHlsUrl(url) });
        inst.attachMediaElement(videoEl);
        inst.load();
        safeAutoplay(videoEl, unmuteBtn, startMuted);
        if (typeof onCreated === "function") onCreated(inst);
      } else {
        videoEl.src = url;
        safeAutoplay(videoEl, unmuteBtn, startMuted);
      }
    });
  }

  function formatQualityLabel(lv) {
    if (!lv) return "Auto";
    var w = Number(lv.width || 0);
    var h = Number(lv.height || 0);
    if (h >= 2000 || w >= 3800) return "4K UHD";
    if (h >= 1000 || w >= 1900) return "1080p Full HD";
    if (h >= 700 || w >= 1260) return "720p HD";
    if (h > 0) return h + "p";
    return "Auto";
  }

  function pickPreferred1080pLevel(levels) {
    if (!Array.isArray(levels) || !levels.length) return -1;
    var bestIdx = -1;
    var bestArea = -1;
    var min1080Idx = -1;
    var min1080Area = Infinity;
    levels.forEach(function (lv, idx) {
      var w = Number(lv.width || 0);
      var h = Number(lv.height || 0);
      var area = w * h;
      if (area >= bestArea) {
        bestArea = area;
        bestIdx = idx;
      }
      if ((h >= 1000 || w >= 1900) && area > 0 && area < min1080Area) {
        min1080Area = area;
        min1080Idx = idx;
      }
    });
    return min1080Idx >= 0 ? min1080Idx : bestIdx;
  }

  function updateQualityBadge(text) {
    var qEl = els().qualityBadge;
    if (!qEl) return;
    if (!text) {
      qEl.classList.add("hidden");
      return;
    }
    qEl.textContent = text;
    qEl.classList.remove("hidden");
  }

  function recordLiveChannelSwitch(channel, list) {
    if (!channel) return;
    var curKey = activeLiveChannel ? (activeLiveChannel.streamUrl || activeLiveChannel.embed || activeLiveChannel.id) : "";
    var newKey = channel.streamUrl || channel.embed || channel.id;
    if (activeLiveChannel && curKey && curKey !== newKey) {
      previousLiveChannel = activeLiveChannel;
      previousLiveList = activeLiveList;
    }
    activeLiveChannel = channel;
    activeLiveList = Array.isArray(list) ? list : [channel];
  }

  function setSignalBadge(el, text, mode) {
    if (!el) return;
    el.textContent = text;
    el.classList.remove("is-ok", "is-warn", "is-err");
    if (mode === "ok") el.classList.add("is-ok");
    else if (mode === "warn") el.classList.add("is-warn");
    else if (mode === "err") el.classList.add("is-err");
  }

  function formatTime(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var r = s % 60;
    var mm = m < 10 ? "0" + m : "" + m;
    var rr = r < 10 ? "0" + r : "" + r;
    return h > 0 ? (h + ":" + mm + ":" + rr) : (mm + ":" + rr);
  }

  function detectSourceKind(url) {
    if (!url) return "embed";
    if (/openplayer\.sbs\/e\/|vidlink\.pro\/|vidfast\.(pro|vc)\/|vidprime\.top\/|vidsrc\.|\/embed\/|\/player\//i.test(url)) return "embed";
    if (/\.m3u8(?:$|\?)/i.test(url) || /mpegurl/i.test(url)) return "hls";
    if (/\.ts(?:$|\?)/i.test(url)) return "mpegts";
    if (/\.(mp4|webm|mkv|m4v)(?:$|\?)/i.test(url)) return "native";
    if (currentSession && currentSession.kind && currentSession.kind !== "channel") return "embed";
    if (/^https?:\/\//i.test(url)) return "hls";
    return "embed";
  }

  function decorateEmbedUrl(url) {
    if (!url || !/openplayer\.sbs\/e\//i.test(url)) return url;
    if (/[?&]color=/i.test(url)) return url;
    return url + (url.indexOf("?") === -1 ? "?" : "&") + "color=00a8ff";
  }

  function canUseLocalProxy() {
    return !!(global.OpenPlayerAPI && typeof global.OpenPlayerAPI.hasLocalProxy === "function" && global.OpenPlayerAPI.hasLocalProxy());
  }

  function toProxyHlsUrl(url) {
    if (!url || url.indexOf("/proxy?url=") === 0) return url;
    var customProxy = "";
    try {
      customProxy = (store.getSettings().corsProxy || "").trim();
    } catch (_) {}
    if (customProxy) {
      return customProxy + encodeURIComponent(url);
    }
    if (canUseLocalProxy()) {
      return "/proxy?url=" + encodeURIComponent(url) + "&rewrite=1";
    }
    return url;
  }

  function safeAutoplay(videoEl, unmuteButtonEl, forceMuted) {
    if (!videoEl) return;
    if (forceMuted) videoEl.muted = true;
    var playPromise;
    try {
      playPromise = videoEl.play();
    } catch (_) {
      playPromise = null;
    }
    if (playPromise && typeof playPromise.then === "function") {
      playPromise.then(function () {
        if (unmuteButtonEl) unmuteButtonEl.classList.toggle("hidden", !videoEl.muted);
      }).catch(function () {
        videoEl.muted = true;
        if (unmuteButtonEl) unmuteButtonEl.classList.remove("hidden");
        try { videoEl.play().catch(function () {}); } catch (_) {}
      });
    }
  }

  function attachHlsStream(videoEl, url, opts) {
    opts = opts || {};
    if (!videoEl || !url) return null;
    var usedProxy = url.indexOf("/proxy?url=") !== -1;

    function createInstance(targetUrl) {
      if (global.Hls && global.Hls.isSupported()) {
        var hls = new global.Hls({
          enableWorker: true,
          lowLatencyMode: false,
          capLevelToPlayerSize: false,
          startLevel: -1,
          maxBufferLength: opts.isPreview ? 24 : 60,
          maxMaxBufferLength: opts.isPreview ? 45 : 120,
          backBufferLength: 20,
          manifestLoadingTimeOut: 10000,
          manifestLoadingMaxRetry: 3,
          fragLoadingMaxRetry: 5
        });
        var netRetries = 0;
        var mediaRetries = 0;

        hls.on(global.Hls.Events.ERROR, function (_ev, data) {
          if (!data || !data.fatal) return;
          if (data.type === global.Hls.ErrorTypes.NETWORK_ERROR) {
            var hasCustomProxy = !!(store.getSettings().corsProxy || "").trim();
            if (!usedProxy && (canUseLocalProxy() || hasCustomProxy)) {
              usedProxy = true;
              if (typeof opts.onStatus === "function") opts.onStatus("Reintentando con Proxy HLS...", "warn");
              try { hls.destroy(); } catch (_) {}
              var proxied = toProxyHlsUrl(url);
              var nextInst = createInstance(proxied);
              if (typeof opts.onReinstance === "function") opts.onReinstance(nextInst);
              return;
            }
            if (netRetries < 4) {
              netRetries++;
              try { hls.startLoad(); return; } catch (_) {}
            }
          }
          if (data.type === global.Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 3) {
            mediaRetries++;
            try { hls.recoverMediaError(); return; } catch (_) {}
          }
          if (typeof opts.onStatus === "function") opts.onStatus("Señal caída", "err");
          if (typeof opts.onFatal === "function") opts.onFatal(data);
        });

        hls.on(global.Hls.Events.MANIFEST_PARSED, function () {
          var s = store.getSettings();
          var qLabel = "HD";
          if (hls.levels && hls.levels.length) {
            var targetIdx = -1;
            if (s.prefer1080p !== false) {
              targetIdx = pickPreferred1080pLevel(hls.levels);
              if (targetIdx >= 0) {
                hls.autoLevelCapping = -1;
                hls.currentLevel = targetIdx;
                hls.loadLevel = targetIdx;
              }
            }
            var refLvl = hls.levels[targetIdx >= 0 ? targetIdx : (hls.currentLevel >= 0 ? hls.currentLevel : hls.levels.length - 1)];
            qLabel = formatQualityLabel(refLvl);
          }
          if (typeof opts.onStatus === "function") {
            opts.onStatus((usedProxy ? "Proxy HLS · " : "HLS Directo · ") + qLabel, "ok");
          }
          if (!opts.isPreview) {
            updateQualityBadge(qLabel);
            enforceSubtitleState();
            renderAudioDrawer();
          }
          safeAutoplay(videoEl, opts.unmuteBtn, opts.startMuted);
        });

        hls.on(global.Hls.Events.LEVEL_SWITCHED, function (_ev, data) {
          var lvl = hls.levels && data && typeof data.level === "number" ? hls.levels[data.level] : null;
          if (!lvl) return;
          var qLabel = formatQualityLabel(lvl);
          if (typeof opts.onStatus === "function") {
            opts.onStatus((usedProxy ? "Proxy HLS · " : "HLS Directo · ") + qLabel, "ok");
          }
          if (!opts.isPreview) updateQualityBadge(qLabel);
        });

        hls.on(global.Hls.Events.SUBTITLE_TRACKS_UPDATED, function () {
          if (!opts.isPreview) {
            enforceSubtitleState();
            renderAudioDrawer();
          }
        });
        hls.on(global.Hls.Events.AUDIO_TRACKS_UPDATED, function () {
          if (!opts.isPreview) renderAudioDrawer();
        });

        hls.loadSource(targetUrl);
        hls.attachMedia(videoEl);
        return hls;
      }

      if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
        videoEl.src = targetUrl;
        safeAutoplay(videoEl, opts.unmuteBtn, opts.startMuted);
      }
      return null;
    }

    if (!global.Hls) {
      ensureHlsLoaded(function () {
        if (!videoEl || videoEl.classList.contains("hidden")) return;
        var inst = createInstance(url);
        if (typeof opts.onReinstance === "function") opts.onReinstance(inst);
      });
      return null;
    }

    return createInstance(url);
  }

  /* --- Home Magis Live Autoplay Engine ----------------------------------- */
  function stopHomeLivePlayer() {
    clearTimeout(homeFallbackTimer);
    homeFallbackTimer = null;
    var e = els();
    if (hlsHome) {
      try { hlsHome.destroy(); } catch (_) {}
      hlsHome = null;
    }
    if (mpegtsHome) {
      try { mpegtsHome.pause(); mpegtsHome.unload(); mpegtsHome.detachMediaElement(); mpegtsHome.destroy(); } catch (_) {}
      mpegtsHome = null;
    }
    if (e.homeVideo) {
      e.homeVideo.pause();
      e.homeVideo.removeAttribute("src");
      e.homeVideo.classList.add("hidden");
    }
    if (e.homeIframe) {
      e.homeIframe.src = "about:blank";
      e.homeIframe.classList.add("hidden");
    }
  }

  function loadHomeLiveChannel(channel, list, idx, fromUserInteraction) {
    var e = els();
    if (!channel || !e.homeVideo || !e.homeIframe) return;
    stopHomeLivePlayer();

    homeChannelList = Array.isArray(list) && list.length ? list : [channel];
    homeChannelIdx = typeof idx === "number" ? idx : Math.max(0, homeChannelList.findIndex(function (c) { return c.id === channel.id; }));
    recordLiveChannelSwitch(channel, homeChannelList);
    store.setLastLiveChannel(channel);

    var target = channel.streamUrl || channel.embed || "";
    if (!target) return;
    var kind = channel.embed ? "embed" : detectSourceKind(target);

    if (e.homeStatus) {
      e.homeStatus.textContent = "Conectando " + channel.name + "...";
      e.homeStatus.classList.remove("hidden");
    }

    if (fromUserInteraction) {
      homeUserUnmuted = true;
    }

    if (kind === "embed") {
      e.homeIframe.classList.remove("hidden");
      e.homeIframe.src = target;
      if (e.homeStatus) e.homeStatus.classList.add("hidden");
      if (e.homeMuteBtn) e.homeMuteBtn.classList.add("hidden");
      setSignalBadge(e.homeSignalBadge, "Embed HD", "ok");
      store.markChannelAlive(channel);
      return;
    }

    e.homeVideo.classList.remove("hidden");
    setSignalBadge(e.homeSignalBadge, "Conectando...", "warn");
    var startMuted = !homeUserUnmuted;
    e.homeVideo.muted = startMuted;

    var markPlaying = function () {
      clearTimeout(homeFallbackTimer);
      store.markChannelAlive(channel);
      if (e.homeStatus) e.homeStatus.classList.add("hidden");
      if (e.homeMuteBtn) e.homeMuteBtn.classList.toggle("hidden", !e.homeVideo.muted);
    };
    e.homeVideo.onplaying = markPlaying;

    if (!fromUserInteraction && homeChannelList.length > 1) {
      homeFallbackTimer = setTimeout(function () {
        if (e.homeVideo && (e.homeVideo.readyState < 2 || e.homeVideo.paused)) {
          store.markChannelDead(channel);
          var nextIdx = (homeChannelIdx + 1) % homeChannelList.length;
          if (nextIdx !== homeChannelIdx && global.OpenPlayerUI && global.OpenPlayerUI.selectHomeChannelByIndex) {
            global.OpenPlayerUI.selectHomeChannelByIndex(nextIdx, false);
          }
        }
      }, 7500);
    }

    if (kind === "hls") {
      hlsHome = attachHlsStream(e.homeVideo, target, {
        isPreview: true,
        startMuted: startMuted,
        unmuteBtn: e.homeMuteBtn,
        onStatus: function (txt, mode) { setSignalBadge(e.homeSignalBadge, txt, mode); },
        onReinstance: function (inst) { hlsHome = inst; },
        onFatal: function () {
          store.markChannelDead(channel);
          if (!fromUserInteraction && homeChannelList.length > 1 && global.OpenPlayerUI && global.OpenPlayerUI.selectHomeChannelByIndex) {
            var nextIdx = (homeChannelIdx + 1) % homeChannelList.length;
            if (nextIdx !== homeChannelIdx) global.OpenPlayerUI.selectHomeChannelByIndex(nextIdx, false);
          } else if (e.homeStatus) {
            e.homeStatus.textContent = "Señal temporalmente no disponible";
          }
        }
      });
    } else if (kind === "mpegts") {
      playMpegtsStream(e.homeVideo, target, true, e.homeMuteBtn, startMuted, function (inst) { mpegtsHome = inst; });
    } else {
      e.homeVideo.src = target;
      safeAutoplay(e.homeVideo, e.homeMuteBtn, startMuted);
    }
  }

  function unmuteHomeLive() {
    var e = els();
    homeUserUnmuted = true;
    if (e.homeVideo) {
      e.homeVideo.muted = false;
      e.homeVideo.play().catch(function () {});
    }
    if (e.homeMuteBtn) e.homeMuteBtn.classList.add("hidden");
  }

  function setHomeVolume(pct) {
    var e = els();
    var vol = Math.max(0, Math.min(1, Number(pct) / 100));
    if (e.homeVideo) {
      e.homeVideo.volume = vol;
      if (vol > 0) {
        homeUserUnmuted = true;
        e.homeVideo.muted = false;
        if (e.homeMuteBtn) e.homeMuteBtn.classList.add("hidden");
      } else {
        e.homeVideo.muted = true;
      }
    }
  }

  /* --- Live TV 16:9 Mini Player ----------------------------------------- */
  function stopMiniPlayer() {
    var e = els();
    if (hlsMini) {
      try { hlsMini.destroy(); } catch (_) {}
      hlsMini = null;
    }
    if (mpegtsMini) {
      try { mpegtsMini.pause(); mpegtsMini.unload(); mpegtsMini.detachMediaElement(); mpegtsMini.destroy(); } catch (_) {}
      mpegtsMini = null;
    }
    if (e.miniVideo) {
      e.miniVideo.pause();
      e.miniVideo.removeAttribute("src");
      e.miniVideo.classList.add("hidden");
    }
    if (e.miniIframe) {
      e.miniIframe.src = "about:blank";
      e.miniIframe.classList.add("hidden");
    }
    if (e.miniPlaceholder) {
      e.miniPlaceholder.classList.remove("hidden");
    }
  }

  function loadMiniChannel(channel, fromUser) {
    var e = els();
    if (!channel || !e.miniVideo || !e.miniIframe) return;
    stopMiniPlayer();
    recordLiveChannelSwitch(channel, null);
    store.setLastLiveChannel(channel);
    var target = channel.streamUrl || channel.embed || "";
    if (!target) return;
    var kind = channel.embed ? "embed" : detectSourceKind(target);
    if (e.miniPlaceholder) e.miniPlaceholder.classList.add("hidden");

    if (kind === "embed") {
      e.miniIframe.classList.remove("hidden");
      e.miniIframe.src = target;
      setSignalBadge(e.miniSignalBadge, "Embed HD", "ok");
      store.markChannelAlive(channel);
      return;
    }

    e.miniVideo.classList.remove("hidden");
    setSignalBadge(e.miniSignalBadge, "Conectando...", "warn");
    var startMuted = !fromUser;
    e.miniVideo.muted = startMuted;
    e.miniVideo.onplaying = function () { store.markChannelAlive(channel); };

    if (kind === "hls") {
      hlsMini = attachHlsStream(e.miniVideo, target, {
        isPreview: true,
        startMuted: startMuted,
        onStatus: function (txt, mode) { setSignalBadge(e.miniSignalBadge, txt, mode); },
        onReinstance: function (inst) { hlsMini = inst; },
        onFatal: function () { store.markChannelDead(channel); }
      });
    } else if (kind === "mpegts") {
      playMpegtsStream(e.miniVideo, target, true, null, startMuted, function (inst) { mpegtsMini = inst; });
    } else {
      e.miniVideo.src = target;
      safeAutoplay(e.miniVideo, null, startMuted);
    }
  }

  function toggleMiniMute() {
    var e = els();
    if (!e.miniVideo) return false;
    e.miniVideo.muted = !e.miniVideo.muted;
    return e.miniVideo.muted;
  }

  /* --- Main Fullscreen Player & Guaranteed Subtitles --------------------- */
  function destroyMainMedia() {
    var e = els();
    embedLoadToken += 1;
    if (hlsMain) {
      try { hlsMain.destroy(); } catch (_) {}
      hlsMain = null;
    }
    if (mpegtsMain) {
      try { mpegtsMain.pause(); mpegtsMain.unload(); mpegtsMain.detachMediaElement(); mpegtsMain.destroy(); } catch (_) {}
      mpegtsMain = null;
    }
    if (e.video) {
      e.video.pause();
      e.video.removeAttribute("src");
      while (e.video.firstChild) e.video.removeChild(e.video.firstChild);
      e.video.load();
    }
    if (e.iframe) {
      e.iframe.src = "about:blank";
    }
    if (currentSubBlobUrl) {
      URL.revokeObjectURL(currentSubBlobUrl);
      currentSubBlobUrl = null;
    }
  }

  function applySubtitleStyle() {
    var s = store.getSettings();
    var root = document.documentElement;
    var sizes = { small: "21px", normal: "28px", big: "36px", huge: "44px" };
    var colors = { white: "#ffffff", yellow: "#fde047", cyan: "#38bdf8", lime: "#a3e635" };
    var bgs = {
      outline: { bg: "transparent", shadow: "0 2px 6px rgba(0,0,0,0.98), 0 0 4px rgba(0,0,0,1)" },
      none: { bg: "transparent", shadow: "none" },
      box: { bg: "rgba(4,7,20,0.84)", shadow: "none" }
    };
    var bgConf = bgs[s.subtitleBg] || bgs.outline;
    root.style.setProperty("--sub-size", sizes[s.subtitleSize] || "28px");
    root.style.setProperty("--sub-color", colors[s.subtitleColor] || "#ffffff");
    root.style.setProperty("--sub-bg", bgConf.bg);
    root.style.setProperty("--sub-shadow", bgConf.shadow);
  }

  function enforceSubtitleState() {
    var s = store.getSettings();
    var e = els();
    var enabled = !!s.subtitlesEnabled;
    if (e.btnCC) {
      e.btnCC.classList.toggle("is-active", enabled);
      e.btnCC.innerHTML = cfg.ICONS.subtitles + "<span>CC: " + (enabled ? "ON" : "OFF") + "</span>";
    }
    if (!enabled) {
      if (hlsMain) {
        try { hlsMain.subtitleTrack = -1; hlsMain.subtitleDisplay = false; } catch (_) {}
      }
      if (e.video && e.video.textTracks) {
        for (var i = 0; i < e.video.textTracks.length; i++) {
          try { e.video.textTracks[i].mode = "disabled"; } catch (_) {}
        }
      }
      if (e.subCueText) {
        e.subCueText.textContent = "";
        e.subCueText.classList.add("hidden");
      }
    } else if (e.video && e.video.textTracks && e.video.textTracks.length) {
      var hasActive = false;
      for (var j = 0; j < e.video.textTracks.length; j++) {
        if (e.video.textTracks[j].mode === "showing") hasActive = true;
      }
      if (!hasActive) e.video.textTracks[0].mode = "showing";
    }
    applySubtitleStyle();
  }

  function toggleSubtitles() {
    var s = store.getSettings();
    store.updateSettings({ subtitlesEnabled: !s.subtitlesEnabled });
    enforceSubtitleState();
    renderAudioDrawer();
  }

  function setSubtitlesEnabled(enabled) {
    store.updateSettings({ subtitlesEnabled: !!enabled });
    enforceSubtitleState();
    renderAudioDrawer();
  }

  function srtToVtt(srtText) {
    var clean = String(srtText || "").replace(/\r+/g, "").trim();
    var body = clean.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
    return "WEBVTT\n\n" + body + "\n";
  }

  function loadLocalSubtitleFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
      var vttText = /\.srt$/i.test(file.name) ? srtToVtt(text) : text;
      if (currentSubBlobUrl) URL.revokeObjectURL(currentSubBlobUrl);
      var blob = new Blob([vttText], { type: "text/vtt" });
      currentSubBlobUrl = URL.createObjectURL(blob);
      var e = els();
      if (e.video) {
        e.video.querySelectorAll("track[data-local='1']").forEach(function (n) { n.remove(); });
        var track = document.createElement("track");
        track.kind = "subtitles";
        track.label = file.name;
        track.srclang = "es";
        track.src = currentSubBlobUrl;
        track.dataset.local = "1";
        track.default = true;
        e.video.appendChild(track);
        setSubtitlesEnabled(true);
        setTimeout(function () {
          if (e.video.textTracks && e.video.textTracks.length) {
            for (var i = 0; i < e.video.textTracks.length; i++) {
              e.video.textTracks[i].mode = (i === e.video.textTracks.length - 1) ? "showing" : "disabled";
            }
          }
        }, 80);
      }
      if (global.OpenPlayerUI) global.OpenPlayerUI.showToast("Subtítulo cargado: " + file.name, "success");
    };
    reader.readAsText(file, "utf-8");
  }

  function showOsd() {
    var e = els();
    if (!e.screen) return;
    e.screen.classList.remove("is-osd-hidden");
    clearTimeout(osdTimer);
    var delayMs = (currentSession && currentSession.mode === "iframe") ? 1800 : 4000;
    osdTimer = setTimeout(function () {
      if (isAnyDrawerOpen()) return;
      if (currentSession && currentSession.mode === "video" && e.video && e.video.paused) return;
      e.screen.classList.add("is-osd-hidden");
    }, delayMs);
  }

  function isAnyDrawerOpen() {
    var e = els();
    return (e.drawerAudio && e.drawerAudio.classList.contains("is-open")) ||
      (e.drawerEpisodes && e.drawerEpisodes.classList.contains("is-open")) ||
      (e.drawerGuide && e.drawerGuide.classList.contains("is-open"));
  }

  function closeDrawers() {
    var e = els();
    if (e.drawerAudio) e.drawerAudio.classList.remove("is-open");
    if (e.drawerEpisodes) e.drawerEpisodes.classList.remove("is-open");
    if (e.drawerGuide) e.drawerGuide.classList.remove("is-open");
    showOsd();
  }

  function toggleDrawer(name) {
    var e = els();
    var target = name === "audio" ? e.drawerAudio : name === "episodes" ? e.drawerEpisodes : e.drawerGuide;
    if (!target) return;
    var wasOpen = target.classList.contains("is-open");
    closeDrawers();
    if (!wasOpen) {
      if (name === "audio") renderAudioDrawer();
      if (name === "episodes") renderEpisodesDrawer();
      if (name === "guide") renderGuideDrawer();
      target.classList.add("is-open");
      var firstFocus = target.querySelector(".focusable");
      if (firstFocus && global.OpenPlayerNav) global.OpenPlayerNav.setFocus(firstFocus);
    }
  }

  function isEpisodicSession(s) {
    return !!(s && (s.kind === "tv" || s.kind === "anime" || s.kind === "novel"));
  }

  function hideUpNext() {
    clearInterval(upNextTimer);
    upNextTimer = null;
    var e = els();
    if (e.upNextCard) e.upNextCard.classList.add("hidden");
  }

  function getAdjacentEpisode(delta) {
    if (!isEpisodicSession(currentSession) || !currentSession.seriesDetail) return null;
    var flat = [];
    currentSession.seriesDetail.seasons.forEach(function (s) {
      s.episodes.forEach(function (ep) { flat.push(ep); });
    });
    var idx = flat.findIndex(function (ep) {
      return ep.season === currentSession.season && ep.episode === currentSession.episode;
    });
    if (idx < 0 || idx + delta < 0 || idx + delta >= flat.length) return null;
    return flat[idx + delta];
  }

  function playEpisodeStep(delta) {
    var target = getAdjacentEpisode(delta);
    if (!target) {
      if (global.OpenPlayerUI) global.OpenPlayerUI.showToast("No hay más episodios en esa dirección", "info");
      return;
    }
    openEpisode(currentSession.seriesDetail, target);
  }

  function triggerUpNextPrompt() {
    if (upNextTimer || !isEpisodicSession(currentSession)) return;
    var nextEp = getAdjacentEpisode(1);
    if (!nextEp) return;
    var e = els();
    if (!e.upNextCard) return;
    upNextCountdown = 10;
    var label = "T" + nextEp.season + " E" + nextEp.episode + " · " + nextEp.name;
    e.upNextTitle.textContent = label + " (" + upNextCountdown + "s)";
    e.upNextCard.classList.remove("hidden");

    upNextTimer = setInterval(function () {
      upNextCountdown -= 1;
      if (upNextCountdown <= 0) {
        hideUpNext();
        if (store.getSettings().autoNextEpisode) playEpisodeStep(1);
      } else {
        e.upNextTitle.textContent = label + " (" + upNextCountdown + "s)";
      }
    }, 1000);
  }

  function zapChannel(delta) {
    if (!currentSession || currentSession.kind !== "channel" || !currentSession.channelsList || !currentSession.channelsList.length) return;
    var list = currentSession.channelsList;
    var nextIdx = (currentSession.channelIndex + delta + list.length) % list.length;
    var nextCh = list[nextIdx];
    openChannelFullscreen(nextCh, list, nextIdx);
    var e = els();
    if (e.zapBanner && e.zapBannerText) {
      e.zapBannerText.textContent = "CH " + (nextIdx + 1) + " · " + nextCh.name + " (" + nextCh.category + ")";
      e.zapBanner.classList.remove("hidden");
      clearTimeout(zapBannerTimer);
      zapBannerTimer = setTimeout(function () { e.zapBanner.classList.add("hidden"); }, 3200);
    }
  }

  function startSessionMedia(url, title, subtitle) {
    var e = els();
    destroyMainMedia();
    stopMiniPlayer();
    stopHomeLivePlayer();
    hideUpNext();
    closeDrawers();

    e.title.textContent = title || "Bora Streaming";
    e.sub.textContent = subtitle || "";
    e.screen.classList.add("is-active");
    showOsd();

    var isChannel = currentSession && currentSession.kind === "channel";
    var isSeries = isEpisodicSession(currentSession);
    if (e.btnPrevEp) e.btnPrevEp.classList.toggle("hidden", !isSeries);
    if (e.btnNextEp) e.btnNextEp.classList.toggle("hidden", !isSeries);
    if (e.btnEpisodes) e.btnEpisodes.classList.toggle("hidden", !isSeries);
    if (e.btnGuide) e.btnGuide.classList.toggle("hidden", !isChannel);
    if (e.btnChPrev) e.btnChPrev.classList.toggle("hidden", !isChannel);
    if (e.btnChNext) e.btnChNext.classList.toggle("hidden", !isChannel);
    if (e.btnPrevCh) e.btnPrevCh.classList.toggle("hidden", !isChannel);

    var kind = detectSourceKind(url);
    if (kind === "embed") {
      var finalEmbedUrl = decorateEmbedUrl(url);
      var loadTok = ++embedLoadToken;
      currentSession.mode = "iframe";
      updateQualityBadge(store.getSettings().prefer1080p !== false ? "Estándar 1080p+" : "Auto HD");
      if (e.btnServer) {
        e.btnServer.classList.toggle("hidden", isChannel);
        if (!isChannel) updateFullscreenServerBtnUI(currentSession.serverId);
      }
      e.video.classList.add("hidden");
      e.iframe.classList.remove("hidden");
      e.osdBottom.classList.toggle("hidden", !isSeries);
      e.seekTrack.parentElement.classList.add("hidden");
      e.btnPlayPause.classList.add("hidden");
      if (e.btnAudio) e.btnAudio.classList.add("hidden");
      if (e.btnCC) e.btnCC.classList.add("hidden");
      if (e.btnAspect) e.btnAspect.classList.add("hidden");
      e.iframe.onload = function () {
        if (loadTok !== embedLoadToken) return;
        try { e.iframe.focus(); } catch (_) {}
        if (global.OpenPlayerAndroid && typeof global.OpenPlayerAndroid.triggerEmbedAutoPlay === "function") {
          setTimeout(function () {
            if (loadTok === embedLoadToken && currentSession && currentSession.mode === "iframe") {
              try { global.OpenPlayerAndroid.triggerEmbedAutoPlay(); } catch (_) {}
            }
          }, 750);
        }
      };
      e.iframe.src = finalEmbedUrl;
    } else {
      currentSession.mode = "video";
      updateQualityBadge("1080p+");
      if (e.btnServer) e.btnServer.classList.add("hidden");
      e.iframe.classList.add("hidden");
      e.video.classList.remove("hidden");
      e.osdBottom.classList.toggle("hidden", isChannel);
      e.seekTrack.parentElement.classList.toggle("hidden", isChannel);
      e.btnPlayPause.classList.toggle("hidden", isChannel);
      if (e.btnAudio) e.btnAudio.classList.remove("hidden");
      if (e.btnCC) e.btnCC.classList.remove("hidden");
      if (e.btnAspect) e.btnAspect.classList.remove("hidden");
      e.video.muted = false;

      if (kind === "hls") {
        hlsMain = attachHlsStream(e.video, url, {
          isPreview: false,
          startMuted: false,
          onReinstance: function (inst) { hlsMain = inst; },
          onFatal: function () {
            if (isChannel && currentSession && currentSession.item) store.markChannelDead(currentSession.item);
            if (global.OpenPlayerUI) global.OpenPlayerUI.showToast("Error al reproducir stream HLS", "error");
          }
        });
      } else if (kind === "mpegts") {
        playMpegtsStream(e.video, url, isChannel, null, false, function (inst) { mpegtsMain = inst; });
      } else {
        e.video.src = url;
        safeAutoplay(e.video, null, false);
      }
      applyAspectMode();
      enforceSubtitleState();
    }

    if (currentSession && (currentSession.kind === "movie" || isEpisodicSession(currentSession))) {
      store.saveWatchProgress({
        id: currentSession.item.id,
        kind: currentSession.kind,
        name: currentSession.item.name,
        img: currentSession.item.img,
        year: currentSession.item.year,
        embed: url,
        season: currentSession.season || null,
        episode: currentSession.episode || null,
        episodeName: currentSession.episodeName || "",
        percent: 15
      });
    }
  }

  var FULLSCREEN_SERVERS = ["vidfast", "vidlink", "vidprime", "openplayer"];

  function updateFullscreenServerBtnUI(serverId) {
    var e = els();
    if (!e.btnServer) return;
    var names = {
      vidfast: "VidFast HD",
      vidlink: "VidLink HD",
      vidprime: "VidPrime HD",
      openplayer: "OpenPlayer"
    };
    e.btnServer.textContent = "Srv: " + (names[serverId] || "VidFast HD");
  }

  function cycleFullscreenServer() {
    if (!currentSession || currentSession.mode !== "iframe" || currentSession.kind === "channel" || !currentSession.item) return;
    var curId = currentSession.serverId || "vidfast";
    var idx = FULLSCREEN_SERVERS.indexOf(curId);
    var nextId = FULLSCREEN_SERVERS[(idx + 1) % FULLSCREEN_SERVERS.length];
    currentSession.serverId = nextId;
    store.updateSettings({ preferredServer: nextId });
    var isEp = isEpisodicSession(currentSession);
    var fallbackEmbed = isEp && currentSession.epObj ? currentSession.epObj.embed : currentSession.item.embed;
    var newUrl = (cfg && typeof cfg.buildServerEmbedUrl === "function")
      ? cfg.buildServerEmbedUrl(nextId, currentSession.kind || "movie", currentSession.item.id, currentSession.season || 1, currentSession.episode || 1, fallbackEmbed)
      : fallbackEmbed;
    if (!newUrl) return;
    updateFullscreenServerBtnUI(nextId);
    var e = els();
    if (e.iframe) e.iframe.src = decorateEmbedUrl(newUrl);
    if (global.OpenPlayerUI && global.OpenPlayerUI.showToast) {
      var lbl = (cfg && typeof cfg.getEmbedServerLabel === "function") ? cfg.getEmbedServerLabel(nextId) : nextId;
      global.OpenPlayerUI.showToast("Servidor: " + lbl, "info");
    }
  }

  function openMovie(movie) {
    var srv = store.getSettings().preferredServer || "auto";
    var resolvedSrv = (srv === "auto" && cfg && typeof cfg.getBestEmbedServerId === "function") ? cfg.getBestEmbedServerId() : (srv === "auto" ? "vidfast" : srv);
    currentSession = { kind: "movie", item: movie, mode: "iframe", serverId: resolvedSrv };
    var url = (cfg && typeof cfg.buildServerEmbedUrl === "function")
      ? cfg.buildServerEmbedUrl(resolvedSrv, "movie", movie.id, 1, 1, movie.embed)
      : movie.embed;
    startSessionMedia(url, movie.name, movie.year ? (t("movie") + " · " + movie.year) : t("movie"));
  }

  function openEpisode(seriesDetail, ep) {
    store.markEpisodeWatched(seriesDetail.id, ep.season, ep.episode);
    var srv = store.getSettings().preferredServer || "auto";
    var resolvedSrv = (srv === "auto" && cfg && typeof cfg.getBestEmbedServerId === "function") ? cfg.getBestEmbedServerId() : (srv === "auto" ? "vidfast" : srv);
    currentSession = {
      kind: seriesDetail.kind || "tv",
      item: seriesDetail,
      seriesDetail: seriesDetail,
      epObj: ep,
      season: ep.season,
      episode: ep.episode,
      episodeName: ep.name,
      mode: "iframe",
      serverId: resolvedSrv
    };
    var url = (cfg && typeof cfg.buildServerEmbedUrl === "function")
      ? cfg.buildServerEmbedUrl(resolvedSrv, seriesDetail.kind || "tv", seriesDetail.id, ep.season, ep.episode, ep.embed)
      : ep.embed;
    var sub = "T" + ep.season + " · E" + ep.episode + " · " + ep.name;
    startSessionMedia(url, seriesDetail.name, sub);
  }

  function openChannelFullscreen(channel, list, index) {
    var channelsList = Array.isArray(list) && list.length ? list : [channel];
    var idx = typeof index === "number" ? index : Math.max(0, channelsList.findIndex(function (c) { return c.id === channel.id; }));
    recordLiveChannelSwitch(channel, channelsList);
    store.setLastLiveChannel(channel);
    currentSession = {
      kind: "channel",
      item: channel,
      channelsList: channelsList,
      channelIndex: idx,
      mode: "iframe"
    };
    var url = channel.streamUrl || channel.embed;
    startSessionMedia(url, channel.name, t("channel") + " · " + (channel.category || "LIVE"));
  }

  function showZapBannerText(text) {
    var e = els();
    if (e.zapBanner && e.zapBannerText) {
      e.zapBannerText.textContent = text;
      e.zapBanner.classList.remove("hidden");
      clearTimeout(zapBannerTimer);
      zapBannerTimer = setTimeout(function () { e.zapBanner.classList.add("hidden"); }, 3000);
    }
  }

  function jumpToPreviousChannel() {
    if (!previousLiveChannel) {
      if (global.OpenPlayerUI) global.OpenPlayerUI.showToast("No hay un canal anterior guardado todavía", "info");
      return;
    }
    var target = previousLiveChannel;
    var list = (currentSession && currentSession.kind === "channel" && currentSession.channelsList)
      ? currentSession.channelsList
      : (previousLiveList || [target]);
    var idx = list.findIndex(function (c) {
      return (c.streamUrl || c.embed || c.id) === (target.streamUrl || target.embed || target.id);
    });
    if (idx < 0) {
      list = [target];
      idx = 0;
    }
    if (currentSession && currentSession.kind === "channel") {
      openChannelFullscreen(target, list, idx);
      showZapBannerText("CH " + (idx + 1) + " · " + target.name + " (Anterior)");
    } else if (global.OpenPlayerUI && global.OpenPlayerUI.playHomeChannelDirect) {
      global.OpenPlayerUI.playHomeChannelDirect(target);
    } else {
      openChannelFullscreen(target, list, idx);
    }
  }

  function inputChannelDigit(digit) {
    if (!/^\d$/.test(String(digit))) return;
    channelDigitBuffer = (channelDigitBuffer + String(digit)).slice(-3);
    showZapBannerText("CH " + channelDigitBuffer);
    clearTimeout(channelDigitTimer);
    channelDigitTimer = setTimeout(function () {
      var num = parseInt(channelDigitBuffer, 10);
      channelDigitBuffer = "";
      if (!num || num < 1) return;
      var list = (currentSession && currentSession.kind === "channel" && currentSession.channelsList)
        ? currentSession.channelsList
        : (homeChannelList && homeChannelList.length ? homeChannelList : global.OpenPlayerAPI.getAllChannels());
      if (!list || !list.length) return;
      var idx = Math.min(list.length - 1, num - 1);
      var ch = list[idx];
      if (!ch) return;
      if (currentSession && currentSession.kind === "channel") {
        openChannelFullscreen(ch, list, idx);
        showZapBannerText("CH " + (idx + 1) + " · " + ch.name);
      } else if (global.OpenPlayerUI && global.OpenPlayerUI.selectHomeChannelByIndex) {
        global.OpenPlayerUI.selectHomeChannelByIndex(idx, true);
      }
    }, 900);
  }

  function updateSleepButtonUI() {
    var btn = els().btnSleep;
    if (!btn) return;
    if (!sleepEndsAt || sleepEndsAt <= Date.now()) {
      btn.classList.remove("is-active");
      btn.innerHTML = cfg.ICONS.timer + "<span>Temporizador</span>";
      return;
    }
    var minsLeft = Math.max(1, Math.ceil((sleepEndsAt - Date.now()) / 60000));
    btn.classList.add("is-active");
    btn.innerHTML = cfg.ICONS.timer + "<span>Dormir: " + minsLeft + "m</span>";
  }

  function setSleepTimer(minutes) {
    clearTimeout(sleepTimerTimeout);
    clearInterval(sleepTimerTick);
    sleepTimerTimeout = null;
    sleepTimerTick = null;
    var mins = Number(minutes || 0);
    if (!mins || mins <= 0) {
      sleepEndsAt = 0;
      store.updateSettings({ sleepTimerMinutes: 0 });
      updateSleepButtonUI();
      return;
    }
    sleepEndsAt = Date.now() + mins * 60000;
    store.updateSettings({ sleepTimerMinutes: mins });
    updateSleepButtonUI();
    sleepTimerTick = setInterval(updateSleepButtonUI, 20000);
    sleepTimerTimeout = setTimeout(function () {
      sleepEndsAt = 0;
      clearInterval(sleepTimerTick);
      sleepTimerTick = null;
      updateSleepButtonUI();
      var e = els();
      if (e.video && !e.video.paused) e.video.pause();
      if (e.homeVideo && !e.homeVideo.paused) e.homeVideo.pause();
      if (currentSession) closePlayer();
      if (global.OpenPlayerUI) global.OpenPlayerUI.showToast("Temporizador finalizado: reproducción pausada", "info");
    }, mins * 60000);
  }

  function cycleSleepTimer() {
    var options = [0, 30, 60, 90];
    var cur = sleepEndsAt > Date.now() ? (Number(store.getSettings().sleepTimerMinutes) || 30) : 0;
    var next = options[(options.indexOf(cur) + 1) % options.length];
    setSleepTimer(next);
    if (global.OpenPlayerUI) {
      global.OpenPlayerUI.showToast(next ? ("Temporizador activo: " + next + " minutos") : "Temporizador desactivado", "info");
    }
  }

  function closePlayer() {
    var e = els();
    clearTimeout(osdTimer);
    hideUpNext();
    closeDrawers();
    destroyMainMedia();
    if (e.screen) e.screen.classList.remove("is-active");
    currentSession = null;
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
    if (global.OpenPlayerUI) {
      global.OpenPlayerUI.refreshContinueRails();
      global.OpenPlayerUI.resumeActiveLiveView();
    }
  }

  function togglePlayPause() {
    var e = els();
    if (!e.video || !currentSession || currentSession.mode !== "video") return;
    if (e.video.paused) e.video.play().catch(function () {});
    else e.video.pause();
    showOsd();
  }

  function seekRelative(deltaSeconds) {
    var e = els();
    if (!e.video || !currentSession || currentSession.mode !== "video") return;
    if (!isFinite(e.video.duration)) return;
    e.video.currentTime = Math.max(0, Math.min(e.video.duration, (e.video.currentTime || 0) + deltaSeconds));
    showOsd();
  }

  function applyAspectMode() {
    var e = els();
    var mode = store.getSettings().aspectMode || "contain";
    if (e.video) {
      e.video.classList.remove("aspect-cover", "aspect-fill");
      if (mode === "cover") e.video.classList.add("aspect-cover");
      if (mode === "fill") e.video.classList.add("aspect-fill");
    }
    if (e.btnAspect) {
      var label = mode === "cover" ? "Zoom" : mode === "fill" ? "Estirar" : "Original";
      e.btnAspect.innerHTML = cfg.ICONS.aspect + "<span>" + label + "</span>";
    }
  }

  function cycleAspectMode() {
    var modes = ["contain", "cover", "fill"];
    var cur = store.getSettings().aspectMode || "contain";
    var next = modes[(modes.indexOf(cur) + 1) % modes.length];
    store.updateSettings({ aspectMode: next });
    applyAspectMode();
  }

  function toggleFullscreen() {
    var target = els().screen || document.documentElement;
    if (!document.fullscreenElement) {
      if (target.requestFullscreen) target.requestFullscreen().catch(function () {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  }

  function renderAudioDrawer() {
    var container = document.getElementById("drawer-audio-body");
    if (!container) return;
    var s = store.getSettings();
    var audioTracks = hlsMain && Array.isArray(hlsMain.audioTracks) ? hlsMain.audioTracks : [];
    var subTracks = hlsMain && Array.isArray(hlsMain.subtitleTracks) ? hlsMain.subtitleTracks : [];
    var levels = hlsMain && Array.isArray(hlsMain.levels) ? hlsMain.levels : [];

    var html = [];
    html.push('<div class="drawer-block">');
    html.push('<div class="drawer-block-label">' + t("audioAndSubs") + "</div>");
    html.push('<button type="button" class="btn-secondary sub-off-hero focusable ' + (!s.subtitlesEnabled ? "is-active" : "") + '" id="drawer-sub-off-btn">' + cfg.ICONS.close + "<span>" + t("subtitlesOff") + "</span></button>");
    html.push("</div>");

    html.push('<div class="drawer-block"><div class="drawer-block-label">Pistas de Audio</div><div class="pill-grid">');
    if (audioTracks.length) {
      audioTracks.forEach(function (tr, i) {
        var active = hlsMain.audioTrack === i;
        html.push('<button type="button" class="chip-btn focusable ' + (active ? "is-active" : "") + '" data-audio-idx="' + i + '">' + (tr.name || tr.lang || ("Audio " + (i + 1))) + "</button>");
      });
    } else {
      [{ id: "es-419", label: "Español Latino" }, { id: "es", label: "Español" }, { id: "en", label: "English" }].forEach(function (opt) {
        html.push('<button type="button" class="chip-btn focusable ' + (s.preferredAudio === opt.id ? "is-active" : "") + '" data-pref-audio="' + opt.id + '">' + opt.label + "</button>");
      });
    }
    html.push("</div></div>");

    if (subTracks.length) {
      html.push('<div class="drawer-block"><div class="drawer-block-label">Pistas de Subtítulos</div><div class="pill-grid">');
      subTracks.forEach(function (st, i) {
        var active = s.subtitlesEnabled && hlsMain.subtitleTrack === i;
        html.push('<button type="button" class="chip-btn focusable ' + (active ? "is-active" : "") + '" data-sub-idx="' + i + '">' + (st.name || st.lang || ("CC " + (i + 1))) + "</button>");
      });
      html.push("</div></div>");
    }

    if (levels.length) {
      html.push('<div class="drawer-block"><div class="drawer-block-label">Calidad de Video (Estándar 1080p Full HD)</div><div class="pill-grid">');
      html.push('<button type="button" class="chip-btn focusable ' + (s.prefer1080p !== false && hlsMain && hlsMain.currentLevel === pickPreferred1080pLevel(levels) ? "is-active" : (hlsMain && hlsMain.currentLevel === -1 ? "is-active" : "")) + '" data-lvl-idx="-1">Auto 1080p+</button>');
      levels.forEach(function (lv, i) {
        var lbl = formatQualityLabel(lv) + (lv.height ? (" (" + lv.width + "x" + lv.height + ")") : "");
        html.push('<button type="button" class="chip-btn focusable ' + (hlsMain && hlsMain.currentLevel === i ? "is-active" : "") + '" data-lvl-idx="' + i + '">' + lbl + "</button>");
      });
      html.push("</div></div>");
    } else if (currentSession && currentSession.mode === "iframe") {
      html.push('<div class="drawer-block"><div class="drawer-block-label">Calidad de Video (Reproductor Externo)</div>' +
        '<div style="font-size:12.5px;color:var(--muted);line-height:1.45;">La resolución la entrega directamente el servidor del video (usa el engranaje del reproductor para fijar la máxima calidad). Nota: las películas en formato cine panorámico muestran ~800p de alto pero tienen 1920px de ancho (Full HD 1080p).</div></div>');
    }

    html.push('<div class="drawer-block"><div class="drawer-block-label">Tamaño de Subtítulo</div><div class="pill-grid">');
    [["small", "Pequeño"], ["normal", "Normal"], ["big", "Grande"], ["huge", "Muy grande"]].forEach(function (pair) {
      html.push('<button type="button" class="chip-btn focusable ' + (s.subtitleSize === pair[0] ? "is-active" : "") + '" data-sub-size="' + pair[0] + '">' + pair[1] + "</button>");
    });
    html.push("</div></div>");

    html.push('<div class="drawer-block"><div class="drawer-block-label">Color y Fondo</div><div class="pill-grid">');
    [["white", "Blanco"], ["yellow", "Amarillo"], ["cyan", "Cian"], ["lime", "Lima"]].forEach(function (pair) {
      html.push('<button type="button" class="chip-btn focusable ' + (s.subtitleColor === pair[0] ? "is-active" : "") + '" data-sub-color="' + pair[0] + '">' + pair[1] + "</button>");
    });
    [["outline", "Contorno"], ["box", "Caja Negra"], ["none", "Sin fondo"]].forEach(function (pair) {
      html.push('<button type="button" class="chip-btn focusable ' + (s.subtitleBg === pair[0] ? "is-active" : "") + '" data-sub-bg="' + pair[0] + '">' + pair[1] + "</button>");
    });
    html.push("</div></div>");

    html.push('<div class="drawer-block"><div class="drawer-block-label">Cargar Subtítulo Local (.vtt / .srt)</div>');
    html.push('<input type="file" id="drawer-sub-file" accept=".vtt,.srt" class="tv-input focusable"></div>');

    container.innerHTML = html.join("");

    var offBtn = document.getElementById("drawer-sub-off-btn");
    if (offBtn) offBtn.onclick = function () { setSubtitlesEnabled(false); };
    container.querySelectorAll("[data-audio-idx]").forEach(function (btn) {
      btn.onclick = function () { if (hlsMain) hlsMain.audioTrack = Number(btn.dataset.audioIdx); renderAudioDrawer(); };
    });
    container.querySelectorAll("[data-pref-audio]").forEach(function (btn) {
      btn.onclick = function () { store.updateSettings({ preferredAudio: btn.dataset.prefAudio }); renderAudioDrawer(); };
    });
    container.querySelectorAll("[data-sub-idx]").forEach(function (btn) {
      btn.onclick = function () {
        store.updateSettings({ subtitlesEnabled: true });
        if (hlsMain) { hlsMain.subtitleTrack = Number(btn.dataset.subIdx); hlsMain.subtitleDisplay = true; }
        enforceSubtitleState();
        renderAudioDrawer();
      };
    });
    container.querySelectorAll("[data-lvl-idx]").forEach(function (btn) {
      btn.onclick = function () {
        if (!hlsMain) return;
        var chosen = Number(btn.dataset.lvlIdx);
        if (chosen === -1 && hlsMain.levels && hlsMain.levels.length && store.getSettings().prefer1080p !== false) {
          var pref = pickPreferred1080pLevel(hlsMain.levels);
          hlsMain.currentLevel = pref >= 0 ? pref : -1;
        } else {
          hlsMain.currentLevel = chosen;
        }
        renderAudioDrawer();
      };
    });
    container.querySelectorAll("[data-sub-size]").forEach(function (btn) {
      btn.onclick = function () { store.updateSettings({ subtitleSize: btn.dataset.subSize }); applySubtitleStyle(); renderAudioDrawer(); };
    });
    container.querySelectorAll("[data-sub-color]").forEach(function (btn) {
      btn.onclick = function () { store.updateSettings({ subtitleColor: btn.dataset.subColor }); applySubtitleStyle(); renderAudioDrawer(); };
    });
    container.querySelectorAll("[data-sub-bg]").forEach(function (btn) {
      btn.onclick = function () { store.updateSettings({ subtitleBg: btn.dataset.subBg }); applySubtitleStyle(); renderAudioDrawer(); };
    });
    var fileInput = document.getElementById("drawer-sub-file");
    if (fileInput) {
      fileInput.onchange = function () { if (fileInput.files && fileInput.files[0]) loadLocalSubtitleFile(fileInput.files[0]); };
    }
  }

  function renderEpisodesDrawer(selectedSeason) {
    var body = document.getElementById("drawer-episodes-body");
    if (!body || !currentSession || !currentSession.seriesDetail) return;
    var detail = currentSession.seriesDetail;
    var activeSeasonNum = selectedSeason || currentSession.season || (detail.seasons[0] && detail.seasons[0].season) || 1;
    var seasonObj = detail.seasons.find(function (s) { return s.season === activeSeasonNum; }) || detail.seasons[0];

    var html = ['<div class="season-tabs">'];
    detail.seasons.forEach(function (s) {
      html.push('<button type="button" class="chip-btn focusable ' + (s.season === activeSeasonNum ? "is-active" : "") + '" data-d-season="' + s.season + '">T' + s.season + "</button>");
    });
    html.push("</div><div style='display:flex;flex-direction:column;gap:8px;'>");
    if (seasonObj) {
      seasonObj.episodes.forEach(function (ep) {
        var isCur = ep.season === currentSession.season && ep.episode === currentSession.episode;
        var watched = store.isEpisodeWatched(detail.id, ep.season, ep.episode);
        html.push('<button type="button" class="channel-row focusable ' + (isCur ? "is-playing" : "") + '" data-d-ep="' + ep.episode + '">' +
          '<span class="channel-num">E' + ep.episode + "</span>" +
          "<span></span>" +
          '<div class="channel-meta"><div class="channel-name">' + ep.name + '</div><div class="channel-cat-label">Temporada ' + ep.season + (watched ? " · Visto" : "") + "</div></div>" +
          (isCur ? '<span class="eq-bars"><span></span><span></span><span></span></span>' : "") +
          "</button>");
      });
    }
    html.push("</div>");
    body.innerHTML = html.join("");

    body.querySelectorAll("[data-d-season]").forEach(function (btn) {
      btn.onclick = function () { renderEpisodesDrawer(Number(btn.dataset.dSeason)); };
    });
    body.querySelectorAll("[data-d-ep]").forEach(function (btn) {
      btn.onclick = function () {
        var epNum = Number(btn.dataset.dEp);
        var ep = seasonObj && seasonObj.episodes.find(function (x) { return x.episode === epNum; });
        if (ep) openEpisode(detail, ep);
      };
    });
  }

  function renderGuideDrawer() {
    var body = document.getElementById("drawer-guide-body");
    if (!body || !currentSession || !currentSession.channelsList) return;
    var html = ['<div style="display:flex;flex-direction:column;gap:8px;">'];
    currentSession.channelsList.slice(0, 120).forEach(function (ch, idx) {
      var active = idx === currentSession.channelIndex;
      html.push('<button type="button" class="channel-row focusable ' + (active ? "is-playing" : "") + '" data-guide-idx="' + idx + '">' +
        '<span class="channel-num">' + (idx + 1) + "</span>" +
        '<img class="channel-logo" src="' + (ch.img || global.OpenPlayerAPI.makeChannelBadgeSvg(ch.name, ch.category)) + '" alt="" referrerpolicy="no-referrer">' +
        '<div class="channel-meta"><div class="channel-name">' + ch.name + '</div><div class="channel-cat-label">' + ch.category + "</div></div>" +
        (active ? '<span class="eq-bars"><span></span><span></span><span></span></span>' : "") +
        "</button>");
    });
    html.push("</div>");
    body.innerHTML = html.join("");
    body.querySelectorAll("[data-guide-idx]").forEach(function (btn) {
      btn.onclick = function () {
        var idx = Number(btn.dataset.guideIdx);
        openChannelFullscreen(currentSession.channelsList[idx], currentSession.channelsList, idx);
      };
    });
  }

  function bindEvents() {
    var e = els();
    if (!e.screen) return;

    e.screen.addEventListener("mousemove", showOsd);
    if (e.osdHoverZone) {
      e.osdHoverZone.addEventListener("mouseenter", showOsd);
      e.osdHoverZone.addEventListener("mousemove", showOsd);
    }
    if (e.btnServer) e.btnServer.onclick = cycleFullscreenServer;
    document.getElementById("player-btn-back").onclick = closePlayer;
    e.btnPlayPause.onclick = togglePlayPause;
    e.btnPrevEp.onclick = function () { playEpisodeStep(-1); };
    e.btnNextEp.onclick = function () { playEpisodeStep(1); };
    e.btnEpisodes.onclick = function () { toggleDrawer("episodes"); };
    e.btnAudio.onclick = function () { toggleDrawer("audio"); };
    e.btnCC.onclick = toggleSubtitles;
    e.btnGuide.onclick = function () { toggleDrawer("guide"); };
    e.btnChPrev.onclick = function () { zapChannel(-1); };
    e.btnChNext.onclick = function () { zapChannel(1); };
    if (e.btnPrevCh) e.btnPrevCh.onclick = jumpToPreviousChannel;
    if (e.btnSleep) e.btnSleep.onclick = cycleSleepTimer;
    e.btnAspect.onclick = cycleAspectMode;
    updateSleepButtonUI();
    document.getElementById("player-btn-fullscreen").onclick = toggleFullscreen;

    document.querySelectorAll("[data-close-drawer]").forEach(function (btn) {
      btn.onclick = closeDrawers;
    });
    if (e.upNextPlay) e.upNextPlay.onclick = function () { hideUpNext(); playEpisodeStep(1); };
    if (e.upNextCancel) e.upNextCancel.onclick = hideUpNext;
    if (e.homeMuteBtn) e.homeMuteBtn.onclick = unmuteHomeLive;
    if (e.homeVideo) {
      e.homeVideo.style.cursor = "pointer";
      e.homeVideo.onclick = function () {
        if (homeChannelList && homeChannelList[homeChannelIdx]) {
          openChannelFullscreen(homeChannelList[homeChannelIdx], homeChannelList, homeChannelIdx);
        }
      };
    }

    if (e.seekTrack) {
      e.seekTrack.onclick = function (ev) {
        if (!e.video || !isFinite(e.video.duration)) return;
        var rect = e.seekTrack.getBoundingClientRect();
        var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        e.video.currentTime = ratio * e.video.duration;
      };
    }

    if (e.video) {
      e.video.addEventListener("loadedmetadata", enforceSubtitleState);
      if (e.video.textTracks) e.video.textTracks.addEventListener("addtrack", enforceSubtitleState);
      e.video.addEventListener("play", function () { e.btnPlayPause.innerHTML = cfg.ICONS.pause + "<span>Pausa</span>"; });
      e.video.addEventListener("pause", function () { e.btnPlayPause.innerHTML = cfg.ICONS.play + "<span>Play</span>"; showOsd(); });
      e.video.addEventListener("timeupdate", function () {
        var cur = e.video.currentTime || 0;
        var dur = e.video.duration || 0;
        e.timeCur.textContent = formatTime(cur);
        e.timeTot.textContent = formatTime(dur);
        e.seekFill.style.width = dur > 0 ? ((cur / dur) * 100).toFixed(2) + "%" : "0%";
        if (dur > 40 && dur - cur <= 25 && isEpisodicSession(currentSession)) triggerUpNextPrompt();
      });
      e.video.addEventListener("ended", function () {
        if (isEpisodicSession(currentSession) && store.getSettings().autoNextEpisode) playEpisodeStep(1);
      });
    }
  }

  global.OpenPlayerEngine = {
    bindEvents: bindEvents,
    openMovie: openMovie,
    openEpisode: openEpisode,
    openChannelFullscreen: openChannelFullscreen,
    closePlayer: closePlayer,
    loadHomeLiveChannel: loadHomeLiveChannel,
    stopHomeLivePlayer: stopHomeLivePlayer,
    unmuteHomeLive: unmuteHomeLive,
    setHomeVolume: setHomeVolume,
    loadMiniChannel: loadMiniChannel,
    stopMiniPlayer: stopMiniPlayer,
    toggleMiniMute: toggleMiniMute,
    togglePlayPause: togglePlayPause,
    seekRelative: seekRelative,
    toggleSubtitles: toggleSubtitles,
    toggleDrawer: toggleDrawer,
    closeDrawers: closeDrawers,
    isAnyDrawerOpen: isAnyDrawerOpen,
    isPlayerActive: function () {
      var s = els().screen;
      return !!(s && s.classList.contains("is-active"));
    },
    isIframeMode: function () {
      return !!(currentSession && currentSession.mode === "iframe");
    },
    decorateEmbedUrl: decorateEmbedUrl,
    playEpisodeStep: playEpisodeStep,
    zapChannel: zapChannel,
    jumpToPreviousChannel: jumpToPreviousChannel,
    inputChannelDigit: inputChannelDigit,
    cycleSleepTimer: cycleSleepTimer,
    setSleepTimer: setSleepTimer,
    toggleFullscreen: toggleFullscreen,
    enforceSubtitleState: enforceSubtitleState,
    applySubtitleStyle: applySubtitleStyle
  };
})(window);
