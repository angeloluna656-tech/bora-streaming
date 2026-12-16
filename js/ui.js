(function (global) {
  "use strict";

  var cfg = global.OpenPlayerConfig;
  var store = global.OpenPlayerStorage;
  var api = global.OpenPlayerAPI;
  var eng = global.OpenPlayerEngine;

  var uiState = {
    activeView: "home",
    homeMagisCat: "featured_hd",
    homeChannels: [],
    homeChannelIdx: 0,
    homeAutoStarted: false,
    heroIdx: 0,
    heroItems: [],
    heroPaused: false,
    moviesFilter: "all",
    moviesYear: "",
    moviesSort: "default",
    moviesPageItems: [],
    moviesCurrentPage: 1,
    moviesTotalPages: 1,
    moviesLoadingMore: false,
    moviesRenderCount: 28,
    seriesFilter: "all",
    seriesSort: "default",
    seriesRenderCount: 28,
    animeFilter: "all",
    animeSort: "default",
    animeRenderCount: 28,
    novelsFilter: "all",
    novelsSort: "default",
    novelsRenderCount: 60,
    liveCategory: "featured_hd",
    liveSearch: "",
    liveRenderLimit: 80,
    activeChannel: null,
    searchQuery: "",
    searchTab: "all",
    searchRemoteChannels: [],
    searchExpanded: { live: false, movies: false, series: false, anime: false, novels: false },
    detailItem: null,
    detailSeriesData: null,
    detailSeason: 1,
    homeCatMenuOpen: false,
    vkbCallback: null
  };

  var APP_VERSION = "4.4.0";
  var moviesObserver = null;
  var seriesObserver = null;
  var animeObserver = null;
  var remoteSearchTimer = null;
  var previewMetaTimer = null;
  var detailFailoverTimer = null;
  var detailAutoSeq = 0;
  var homeRenderTimer = null;
  var homePausedByScroll = false;
  var deferredInstallPrompt = null;
  var pinBypassOnce = false;

  function isLowPowerMode() {
    try {
      return !!store.getSettings().lowPowerMode;
    } catch (_) {
      return false;
    }
  }

  function scheduleHomeRender() {
    clearTimeout(homeRenderTimer);
    homeRenderTimer = setTimeout(function () {
      if (uiState.activeView === "home") renderHomeView();
    }, 90);
  }

  var KIDS_ALLOWED_GENRES = ["animacion", "familia", "comedia", "aventura", "animation", "family", "comedy", "adventure"];

  function isKidsProfileActive() {
    var prof = store.getActiveProfile && store.getActiveProfile();
    return !!(prof && prof.isKids);
  }

  function filterItemsForActiveProfile(list) {
    if (!Array.isArray(list) || !isKidsProfileActive()) return list || [];
    return list.filter(function (it) {
      if (!it || !Array.isArray(it.genres) || !it.genres.length) return false;
      return it.genres.some(function (g) {
        return KIDS_ALLOWED_GENRES.indexOf(String(g).toLowerCase()) !== -1;
      });
    });
  }

  function sortAndFilterDeadChannels(list) {
    var hideDead = !!store.getSettings().hideDeadChannels;
    var alive = [];
    var dead = [];
    (list || []).forEach(function (ch) {
      if (store.isChannelDead(ch)) dead.push(ch);
      else alive.push(ch);
    });
    return hideDead ? alive : alive.concat(dead);
  }

  function updateTopbarProfileUI() {
    var prof = store.getActiveProfile();
    var dot = document.getElementById("topbar-profile-dot");
    var nameEl = document.getElementById("topbar-profile-name");
    if (dot && prof) dot.style.background = prof.color || "#0072d2";
    if (nameEl && prof) nameEl.textContent = prof.name + (prof.isKids ? " · Niños" : "");
  }

  function showToast(msg, type) {
    var box = document.getElementById("toast-container");
    if (!box) return;
    var node = document.createElement("div");
    node.className = "toast-item " + (type === "error" ? "is-error" : type === "success" ? "is-success" : "");
    node.textContent = msg;
    box.appendChild(node);
    setTimeout(function () { node.remove(); }, 3400);
  }

  function applyUiLanguage() {
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      el.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
      el.placeholder = t(el.getAttribute("data-i18n-placeholder"));
    });
  }

  function updateSyncPill() {
    var dot = document.getElementById("sync-dot");
    var txt = document.getElementById("sync-text");
    if (!dot || !txt) return;
    var st = api.state;
    var syncing = st.moviesSyncing || st.seriesSyncing || st.animesSyncing || st.novelsSyncing;
    dot.classList.toggle("is-syncing", syncing);
    var prefix = (!syncing && st.movies.length >= 5000) ? "Catálogo listo: " : "Indexado: ";
    txt.textContent = prefix + st.movies.length + " pelis · " + st.series.length + " series · " + st.animes.length + " anime · " + st.novels.length + " novelas";
  }

  function formatTypeLabel(item) {
    if (item.kind === "channel") {
      return t("channel").toUpperCase() + (item.category ? (" · " + item.category) : "");
    }
    if (item.kind === "anime") return t("anime").toUpperCase();
    if (item.kind === "novel") return t("novel").toUpperCase();
    if (item.kind === "tv") return t("series").toUpperCase();
    var firstGenre = item.genres && item.genres[0] ? (cfg.GENRE_LABELS[item.genres[0]] || item.genres[0]) : "";
    return t("movie").toUpperCase() + (firstGenre ? (" · " + firstGenre.toUpperCase()) : "");
  }

  /* --- Card Builder (Clear Type + Category Badges & Netflix Top 10) ------ */
  function createPosterCard(item, opts) {
    opts = opts || {};
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "poster-card focusable";
    btn.dataset.previewId = String(item.id || "");
    btn.dataset.kind = item.kind || "movie";

    var wrap = document.createElement("div");
    wrap.className = "poster-img-wrap";
    var img = document.createElement("img");
    img.className = "poster-img";
    img.alt = item.name || "";
    wrap.appendChild(img);

    var shade = document.createElement("div");
    shade.className = "poster-shade";

    var topBadges = document.createElement("div");
    topBadges.className = "poster-top-badges";

    var typeTag = document.createElement("span");
    var typeClass = item.kind === "channel"
      ? "is-channel"
      : item.kind === "anime"
        ? "is-anime"
        : item.kind === "novel"
          ? "is-novel"
          : item.kind === "tv"
            ? "is-tv"
            : "is-movie";
    typeTag.className = "poster-type-tag " + typeClass;
    typeTag.textContent = formatTypeLabel(item);
    topBadges.appendChild(typeTag);

    if (opts.progressPercent) {
      var cont = document.createElement("span");
      cont.className = "poster-year-badge";
      cont.textContent = "Continuar";
      topBadges.appendChild(cont);
    } else if (item.year) {
      var y = document.createElement("span");
      y.className = "poster-year-badge";
      y.textContent = String(item.year);
      topBadges.appendChild(y);
    }

    var info = document.createElement("div");
    info.className = "poster-info";
    var kindEl = document.createElement("div");
    kindEl.className = "poster-kind";
    var kindWord = item.kind === "anime" ? t("anime") : item.kind === "novel" ? t("novel") : item.kind === "tv" ? t("series") : t("movie");
    if (item.season && item.episode) {
      kindEl.textContent = "T" + item.season + " · E" + item.episode + " · " + kindWord;
    } else {
      kindEl.textContent = item.kind === "channel" ? (item.categoryName || item.source || "TV") : kindWord;
    }
    var titleEl = document.createElement("div");
    titleEl.className = "poster-title";
    titleEl.textContent = item.name || "";
    info.appendChild(kindEl);
    info.appendChild(titleEl);

    btn.appendChild(wrap);
    btn.appendChild(shade);
    btn.appendChild(topBadges);

    if (opts.rank && opts.rank <= 10) {
      var topNum = document.createElement("div");
      topNum.className = "poster-top10-num";
      topNum.textContent = String(opts.rank);
      btn.appendChild(topNum);
    }

    btn.appendChild(info);

    if (opts.progressPercent) {
      var pbar = document.createElement("div");
      pbar.className = "poster-progress-bar";
      var pfill = document.createElement("div");
      pfill.className = "poster-progress-fill";
      pfill.style.width = opts.progressPercent + "%";
      pbar.appendChild(pfill);
      btn.appendChild(pbar);
    }

    api.attachImageWithFallback(img, item);

    btn.addEventListener("mouseenter", function () { updatePreviewPanel(item); });
    btn.addEventListener("focus", function () { updatePreviewPanel(item); });
    btn.addEventListener("click", function () {
      if (item.kind === "channel") {
        eng.openChannelFullscreen(item, [item], 0);
      } else {
        openDetailModal(item);
      }
    });
    return btn;
  }

  function updatePreviewFromCard(cardEl) {
    if (!cardEl) return;
    var id = cardEl.dataset.previewId;
    var kind = cardEl.dataset.kind;
    var found = kind === "tv"
      ? api.state.seriesMap[id]
      : kind === "anime"
        ? api.state.animesMap[id]
        : kind === "novel"
          ? api.state.novelsMap[id]
          : api.state.moviesMap[id];
    if (found) updatePreviewPanel(found);
  }

  function updatePreviewPanel(item) {
    if (!item || item.kind === "channel") return;
    var prefix = (uiState.activeView === "series" || uiState.activeView === "anime" || uiState.activeView === "novels")
      ? uiState.activeView
      : "movies";
    var panel = document.getElementById(prefix + "-preview-panel");
    if (!panel) return;
    var img = panel.querySelector("img");
    var title = panel.querySelector(".preview-title");
    var meta = panel.querySelector(".preview-meta");
    var synEl = panel.querySelector(".preview-synopsis");
    var playBtn = panel.querySelector("[data-preview-play]");
    var infoBtn = panel.querySelector("[data-preview-info]");
    var kindLabel = item.kind === "anime" ? t("anime") : item.kind === "novel" ? t("novel") : item.kind === "tv" ? t("series") : t("movie");
    if (img) api.attachImageWithFallback(img, item);
    if (title) title.textContent = item.name || "";
    if (meta) {
      var parts = [kindLabel];
      if (item.year) parts.push(String(item.year));
      if (item.imdbRating) parts.push("IMDb " + item.imdbRating);
      if (item.runtime) parts.push(item.runtime);
      if (item.genres && item.genres.length) {
        parts.push(item.genres.slice(0, 3).map(function (g) { return cfg.GENRE_LABELS[g] || g; }).join(" · "));
      }
      meta.textContent = parts.join("  •  ");
    }
    if (synEl) {
      synEl.textContent = item.synopsisEs || "Cargando sinopsis y puntaje...";
    }
    if (playBtn) {
      playBtn.onclick = function () {
        if (item.kind === "tv" || item.kind === "anime" || item.kind === "novel") openDetailModal(item);
        else eng.openMovie(item);
      };
    }
    if (infoBtn) {
      infoBtn.onclick = function () { openDetailModal(item); };
    }

    clearTimeout(previewMetaTimer);
    if (!item.synopsisEs || !item.imdbRating) {
      previewMetaTimer = setTimeout(function () {
        api.fetchMediaMetadata(item).then(function (m) {
          if (!m) return;
          if (title && title.textContent !== item.name) return;
          if (meta) {
            var updated = [kindLabel];
            if (item.year) updated.push(String(item.year));
            if (m.imdbRating) updated.push((m.voteSource || "IMDb") + " " + m.imdbRating);
            if (m.runtime) updated.push(m.runtime);
            if (m.genres && m.genres.length) updated.push(m.genres.slice(0, 3).join(" · "));
            meta.textContent = updated.join("  •  ");
          }
          if (synEl && m.synopsisEs) synEl.textContent = m.synopsisEs;
        });
      }, 280);
    }
  }

  /* --- Home Magis Live Stage + Non-Scrolling Category Grid --------------- */
  function getHomeChannelsByCategory(catId) {
    if (catId === "openplayer_api") return Promise.resolve(api.state.apiChannels || []);
    if (catId === "anime_live") return api.getAnimeLiveChannels();
    return api.fetchIptvCategoryChannels(catId);
  }

  function renderHomeMagisStage(shouldAutoplay) {
    var toggleBtn = document.getElementById("home-cat-toggle-btn");
    var gridEl = document.getElementById("home-cat-grid");
    var hideDeadBtn = document.getElementById("home-hide-dead-btn");
    var listHost = document.getElementById("home-magis-ch-list");
    if (!listHost) return;

    var quickCats = [
      { id: "featured_hd", label: "Destacados HD" },
      { id: "openplayer_api", label: "OpenPlayer TV" },
      { id: "anime_live", label: "Anime 24/7 (1080p)" },
      { id: "movies", label: "Cine 24/7" },
      { id: "series", label: "Series 24/7" },
      { id: "entertainment", label: "Entretenimiento" },
      { id: "kids", label: "Infantil" },
      { id: "comedy", label: "Comedia" },
      { id: "classic", label: "Clásicos" },
      { id: "family", label: "Familia" },
      { id: "cooking", label: "Cocina" },
      { id: "sports", label: "Deportes" },
      { id: "news", label: "Noticias" },
      { id: "animation", label: "Animación" },
      { id: "documentary", label: "Documentales" },
      { id: "music", label: "Música" },
      { id: "culture", label: "Cultura" },
      { id: "lifestyle", label: "Estilo de Vida" },
      { id: "travel", label: "Viajes" },
      { id: "education", label: "Educación" },
      { id: "religious", label: "Religiosos" },
      { id: "science", label: "Ciencia" },
      { id: "relax", label: "Relajación" },
      { id: "auto", label: "Autos" },
      { id: "outdoor", label: "Naturaleza" },
      { id: "weather", label: "Clima" },
      { id: "business", label: "Negocios" },
      { id: "general", label: "TV General" },
      { id: "ve", label: "Venezuela" },
      { id: "co", label: "Colombia" },
      { id: "mx", label: "México" },
      { id: "es", label: "España" },
      { id: "ar", label: "Argentina" },
      { id: "latam", label: "Latinoamérica" }
    ];

    var activeMeta = quickCats.find(function (q) { return q.id === uiState.homeMagisCat; }) || quickCats[0];
    if (toggleBtn) {
      toggleBtn.innerHTML = activeMeta.label + " · Categorías &#9662;";
      toggleBtn.classList.toggle("is-active", !!uiState.homeCatMenuOpen);
    }
    if (hideDeadBtn) {
      var hd = !!store.getSettings().hideDeadChannels;
      hideDeadBtn.classList.toggle("is-active", hd);
      hideDeadBtn.textContent = hd ? "Solo Activos" : "Activos";
    }
    if (gridEl) {
      gridEl.classList.toggle("hidden", !uiState.homeCatMenuOpen);
      gridEl.innerHTML = "";
      quickCats.forEach(function (qc) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chip-btn focusable " + (uiState.homeMagisCat === qc.id ? "is-active" : "");
        btn.textContent = qc.label;
        btn.onclick = function () {
          uiState.homeMagisCat = qc.id;
          uiState.homeChannelIdx = 0;
          uiState.homeCatMenuOpen = false;
          renderHomeMagisStage(true);
        };
        gridEl.appendChild(btn);
      });
      var allCatsBtn = document.createElement("button");
      allCatsBtn.type = "button";
      allCatsBtn.className = "chip-btn focusable";
      allCatsBtn.style.gridColumn = "1 / -1";
      allCatsBtn.style.justifyContent = "center";
      allCatsBtn.style.borderColor = "rgba(56, 189, 248, 0.45)";
      allCatsBtn.textContent = "Ver todas las categorías (51)";
      allCatsBtn.onclick = function () {
        uiState.homeCatMenuOpen = false;
        navigateTo("live");
      };
      gridEl.appendChild(allCatsBtn);
    }

    getHomeChannelsByCategory(uiState.homeMagisCat).then(function (channels) {
      uiState.homeChannels = sortAndFilterDeadChannels(channels || []);
      listHost.innerHTML = "";
      if (!uiState.homeChannels.length) {
        listHost.innerHTML = '<div style="padding:14px;color:var(--muted);font-size:13px;">Cargando canales o todos filtrados...</div>';
        return;
      }

      if (shouldAutoplay && !uiState.homeAutoStarted) {
        var last = store.getLastLiveChannel();
        if (last && uiState.homeMagisCat === "featured_hd") {
          var foundIdx = uiState.homeChannels.findIndex(function (c) { return c.streamUrl === last.streamUrl || c.id === last.id; });
          if (foundIdx >= 0) uiState.homeChannelIdx = foundIdx;
        }
      }

      var maxCh = isLowPowerMode() ? 30 : 60;
      uiState.homeChannels.slice(0, maxCh).forEach(function (ch, idx) {
        var isCur = idx === uiState.homeChannelIdx;
        var isDead = store.isChannelDead(ch);
        var row = document.createElement("button");
        row.type = "button";
        row.className = "channel-row focusable " + (isCur ? "is-playing" : "") + (isDead ? " dead-channel-row" : "");
        row.innerHTML =
          '<span class="channel-num">' + (idx + 1) + "</span>" +
          '<img class="channel-logo" src="' + (ch.img || api.makeChannelBadgeSvg(ch.name, ch.category)) + '" alt="" referrerpolicy="no-referrer">' +
          '<div class="channel-meta"><div class="channel-name">' + ch.name + '</div><div class="channel-cat-label">' + ch.category + (isDead ? " · Sin señal previa" : "") + "</div></div>" +
          (isCur ? '<span class="eq-bars"><span></span><span></span><span></span></span>' : "");
        var logoImg = row.querySelector("img");
        if (logoImg) {
          logoImg.onerror = function () { logoImg.src = api.makeChannelBadgeSvg(ch.name, ch.category); };
        }
        row.onclick = function () {
          if (uiState.homeChannelIdx === idx && uiState.homeAutoStarted) {
            eng.openChannelFullscreen(ch, uiState.homeChannels, idx);
          } else {
            selectHomeChannelByIndex(idx, true);
          }
        };
        row.ondblclick = function () {
          eng.openChannelFullscreen(ch, uiState.homeChannels, idx);
        };
        listHost.appendChild(row);
      });

      if (shouldAutoplay) {
        selectHomeChannelByIndex(uiState.homeChannelIdx, false);
        uiState.homeAutoStarted = true;
      } else {
        var firstCh = uiState.homeChannels[uiState.homeChannelIdx] || uiState.homeChannels[0];
        var tEl = document.getElementById("home-live-ch-title");
        var cEl = document.getElementById("home-live-ch-cat");
        var stEl = document.getElementById("home-live-status");
        if (firstCh && tEl) tEl.textContent = (uiState.homeChannelIdx + 1) + " · " + firstCh.name;
        if (firstCh && cEl) cEl.textContent = firstCh.category + " · " + (firstCh.categoryName || firstCh.source || "LISTO");
        if (stEl) {
          stEl.textContent = "Pulsa un canal para iniciar TV en Vivo";
          stEl.classList.remove("hidden");
        }
      }
    });
  }

  function playHomeChannelDirect(ch) {
    if (!ch) return;
    if (!uiState.homeChannels || !uiState.homeChannels.length) {
      uiState.homeChannels = [ch];
      selectHomeChannelByIndex(0, true);
      return;
    }
    var idx = uiState.homeChannels.findIndex(function (c) {
      return (c.streamUrl || c.embed || c.id) === (ch.streamUrl || ch.embed || ch.id);
    });
    if (idx < 0) {
      uiState.homeChannels.unshift(ch);
      idx = 0;
    }
    selectHomeChannelByIndex(idx, true);
  }

  function selectHomeChannelByIndex(idx, fromUser) {
    if (!uiState.homeChannels || !uiState.homeChannels.length) return;
    var safeIdx = (idx + uiState.homeChannels.length) % uiState.homeChannels.length;
    uiState.homeChannelIdx = safeIdx;
    var ch = uiState.homeChannels[safeIdx];

    var titleEl = document.getElementById("home-live-ch-title");
    var catEl = document.getElementById("home-live-ch-cat");
    if (titleEl) titleEl.textContent = (safeIdx + 1) + " · " + ch.name;
    if (catEl) catEl.textContent = ch.category + " · " + (ch.categoryName || ch.source || "EN VIVO");

    document.querySelectorAll("#home-magis-ch-list .channel-row").forEach(function (n, i) {
      n.classList.toggle("is-playing", i === safeIdx);
    });

    eng.loadHomeLiveChannel(ch, uiState.homeChannels, safeIdx, !!fromUser);
  }

  function buildRailSection(title, iconSvg, items, opts) {
    opts = opts || {};
    var sec = document.createElement("section");
    sec.className = "rail-section";

    var head = document.createElement("div");
    head.className = "rail-header";
    var h = document.createElement("h2");
    h.className = "rail-title";
    h.innerHTML = (iconSvg || "") + "<span>" + title + "</span>";

    var controls = document.createElement("div");
    controls.className = "rail-controls";
    if (opts.onViewAll) {
      var allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "chip-btn focusable";
      allBtn.textContent = t("viewAll");
      allBtn.onclick = opts.onViewAll;
      controls.appendChild(allBtn);
    }
    var prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "rail-nav-btn";
    prevBtn.tabIndex = -1;
    prevBtn.innerHTML = cfg.ICONS.chevronLeft;
    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "rail-nav-btn";
    nextBtn.tabIndex = -1;
    nextBtn.innerHTML = cfg.ICONS.chevronRight;
    controls.appendChild(prevBtn);
    controls.appendChild(nextBtn);

    head.appendChild(h);
    head.appendChild(controls);

    var track = document.createElement("div");
    track.className = "rail-track";
    var defaultLimit = isLowPowerMode() ? 10 : 12;
    var cap = opts.maxItems ? Math.min(opts.maxItems, defaultLimit) : defaultLimit;
    items.slice(0, cap).forEach(function (item, idx) {
      track.appendChild(createPosterCard(item, {
        rank: opts.ranked ? (idx + 1) : 0,
        progressPercent: item.percent || 0
      }));
    });

    prevBtn.onclick = function () { global.safeScrollBy(track, -620, 0); };
    nextBtn.onclick = function () { global.safeScrollBy(track, 620, 0); };

    sec.appendChild(head);
    sec.appendChild(track);
    return sec;
  }

  function buildHeroItems() {
    var pool = [];
    var seen = Object.create(null);
    api.state.moviesCurrentYear.concat(api.state.movies).forEach(function (m) {
      if (!m || !m.id || seen[m.id]) return;
      seen[m.id] = true;
      pool.push(m);
    });
    pool.sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
    return pool.slice(0, 5);
  }

  function renderHeroSlide(idx) {
    if (!uiState.heroItems.length) return;
    uiState.heroIdx = (idx + uiState.heroItems.length) % uiState.heroItems.length;
    var heroItem = uiState.heroItems[uiState.heroIdx];
    var heroImg = document.getElementById("hero-backdrop");
    var heroBadge = document.getElementById("hero-badge");
    var heroTitle = document.getElementById("hero-title");
    var heroMeta = document.getElementById("hero-meta");
    var heroPlay = document.getElementById("hero-play-btn");
    var heroInfo = document.getElementById("hero-info-btn");
    var heroFav = document.getElementById("hero-fav-btn");
    var dotsHost = document.getElementById("hero-dots");

    if (heroImg) api.attachImageWithFallback(heroImg, heroItem);
    if (heroBadge) heroBadge.textContent = heroItem.year >= cfg.CURRENT_YEAR ? ("ESTRENO " + heroItem.year) : ("DESTACADO " + (heroItem.year || ""));
    if (heroTitle) heroTitle.textContent = heroItem.name;
    if (heroMeta) {
      var baseHeroText = (heroItem.kind === "tv" ? t("series") : t("movie")) +
        (heroItem.year ? (" · " + heroItem.year) : "") +
        (heroItem.imdbRating ? (" · IMDb " + heroItem.imdbRating) : "") +
        " · Estándar 1080p";
      heroMeta.textContent = heroItem.synopsisEs ? (baseHeroText + " — " + heroItem.synopsisEs) : baseHeroText;
      if (!heroItem.synopsisEs && !heroItem.imdbRating) {
        var slideTargetId = heroItem.id;
        api.fetchMediaMetadata(heroItem).then(function (m) {
          if (!m || !uiState.heroItems[uiState.heroIdx] || uiState.heroItems[uiState.heroIdx].id !== slideTargetId) return;
          var parts = [(heroItem.kind === "tv" ? t("series") : t("movie"))];
          if (heroItem.year) parts.push(String(heroItem.year));
          if (m.imdbRating) parts.push((m.voteSource || "IMDb") + " " + m.imdbRating);
          if (m.runtime) parts.push(m.runtime);
          heroMeta.textContent = parts.join(" · ") + (m.synopsisEs ? (" — " + m.synopsisEs.slice(0, 170)) : "");
        });
      }
    }
    if (heroPlay) {
      heroPlay.onclick = function () {
        if (heroItem.kind === "tv") openDetailModal(heroItem);
        else eng.openMovie(heroItem);
      };
    }
    if (heroInfo) heroInfo.onclick = function () { openDetailModal(heroItem); };
    if (heroFav) {
      var inFav = store.isFavorite(heroItem);
      heroFav.textContent = inFav ? t("inMyList") : t("addMyList");
      heroFav.onclick = function () {
        var res = store.toggleFavorite(heroItem);
        heroFav.textContent = res.added ? t("inMyList") : t("addMyList");
        showToast(res.added ? "Agregado a Mi Lista" : "Quitado de Mi Lista", "success");
      };
    }
    if (dotsHost) {
      dotsHost.innerHTML = "";
      uiState.heroItems.forEach(function (_h, i) {
        var dot = document.createElement("button");
        dot.type = "button";
        dot.className = "hero-dot " + (i === uiState.heroIdx ? "is-active" : "");
        dot.ariaLabel = "Slide " + (i + 1);
        dot.onclick = function () { renderHeroSlide(i); };
        dotsHost.appendChild(dot);
      });
    }
  }

  function renderHomeView() {
    var root = document.getElementById("view-home");
    if (!root) return;

    uiState.heroItems = buildHeroItems();
    if (uiState.heroItems.length) {
      renderHeroSlide(uiState.heroIdx);
    }

    var railsHost = document.getElementById("home-rails");
    if (!railsHost) return;
    railsHost.innerHTML = "";

    var history = store.getWatchHistory();
    if (history.length) {
      railsHost.appendChild(buildRailSection(t("continueWatching"), cfg.ICONS.play, history, {
        onViewAll: function () { navigateTo("mylist"); }
      }));
    }

    var recentSorted = filterItemsForActiveProfile(api.state.movies).sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
    if (recentSorted.length) {
      railsHost.appendChild(buildRailSection(t("mostPopular"), cfg.ICONS.flame, recentSorted.slice(0, 10), {
        ranked: true,
        maxItems: 10,
        onViewAll: function () { uiState.moviesFilter = "popular"; navigateTo("movies"); }
      }));
    }

    var releasesRaw = api.state.moviesCurrentYear.length
      ? api.state.moviesCurrentYear
      : recentSorted.filter(function (m) { return Number(m.year) >= cfg.CURRENT_YEAR - 1; });
    var releases = filterItemsForActiveProfile(releasesRaw);
    if (releases.length) {
      railsHost.appendChild(buildRailSection(t("releasesYear", { year: cfg.CURRENT_YEAR }), cfg.ICONS.sparkles, releases, {
        onViewAll: function () { uiState.moviesFilter = "year_curr"; navigateTo("movies"); }
      }));
    }

    var seriesRailList = filterItemsForActiveProfile(api.state.series);
    if (seriesRailList.length) {
      railsHost.appendChild(buildRailSection(t("featuredSeries"), cfg.ICONS.series, seriesRailList.slice(0, 20), {
        onViewAll: function () { navigateTo("series"); }
      }));
    }

    var animeRailList = api.state.animes;
    if (animeRailList.length) {
      railsHost.appendChild(buildRailSection(t("featuredAnime"), cfg.ICONS.anime, animeRailList.slice(0, 20), {
        onViewAll: function () { navigateTo("anime"); }
      }));
    }

    if (!isKidsProfileActive() && api.state.novels.length) {
      railsHost.appendChild(buildRailSection(t("featuredNovels"), cfg.ICONS.novels, api.state.novels.slice(0, 20), {
        onViewAll: function () { navigateTo("novels"); }
      }));
    }

    var genreCounts = {};
    filterItemsForActiveProfile(api.state.movies).forEach(function (m) {
      (m.genres || []).forEach(function (g) {
        if (!genreCounts[g]) genreCounts[g] = [];
        genreCounts[g].push(m);
      });
    });

    (isKidsProfileActive() ? ["animacion", "familia", "aventura", "comedia"] : ["accion", "ciencia-ficcion", "comedia", "terror"]).forEach(function (slug) {
      var list = genreCounts[slug] || [];
      if (list.length >= 4) {
        railsHost.appendChild(buildRailSection("Películas · " + (cfg.GENRE_LABELS[slug] || slug), cfg.ICONS.movies, list, {
          onViewAll: function () { uiState.moviesFilter = slug; navigateTo("movies"); }
        }));
      }
    });
  }

  /* --- Movies View (Infinite Scroll & Native Genre+Year API) ------------- */
  function loadMoviesByFilter(reset) {
    if (reset) {
      uiState.moviesReqId = (uiState.moviesReqId || 0) + 1;
      uiState.moviesCurrentPage = 1;
      uiState.moviesPageItems = [];
      uiState.moviesRenderCount = isLowPowerMode() ? 21 : 28;
      uiState.moviesLoadingMore = false;

      var localMatches = api.state.movies.filter(function (m) {
        if (!m) return false;
        if (selectedYear && Number(m.year) !== Number(selectedYear)) return false;
        if (filter === "year_curr") return Number(m.year) === cfg.CURRENT_YEAR;
        if (filter === "year_prev") return Number(m.year) === cfg.CURRENT_YEAR - 1;
        if (filter !== "all" && filter !== "popular") {
          return Array.isArray(m.genres) && m.genres.indexOf(filter) !== -1;
        }
        return true;
      });
      if (localMatches.length) {
        uiState.moviesPageItems = localMatches;
        renderMoviesGrid(true);
      }
    }
    var reqId = uiState.moviesReqId || 1;
    var filter = uiState.moviesFilter;
    var selectedYear = uiState.moviesYear;

    if ((filter === "all" || filter === "popular") && !selectedYear) {
      api.boostMoviesSync();
      renderMoviesGrid(reset);
      return;
    }

    if (!reset && uiState.moviesLoadingMore) return;
    uiState.moviesLoadingMore = true;
    var opts = {};
    if (filter === "year_curr") opts.year = cfg.CURRENT_YEAR;
    else if (filter === "year_prev") opts.year = cfg.CURRENT_YEAR - 1;
    else if (filter !== "all" && filter !== "popular") opts.genre = filter;

    if (selectedYear) opts.year = selectedYear;

    api.fetchMoviesPage(uiState.moviesCurrentPage, opts).then(function (res) {
      if (reqId !== (uiState.moviesReqId || 1)) return;
      uiState.moviesTotalPages = res.pages || 1;
      var seen = Object.create(null);
      uiState.moviesPageItems.forEach(function (x) { seen[x.id] = true; });
      res.items.forEach(function (x) {
        if (!seen[x.id]) {
          seen[x.id] = true;
          uiState.moviesPageItems.push(x);
        }
      });
      uiState.moviesCurrentPage += 1;
      uiState.moviesLoadingMore = false;
      renderMoviesGrid(reset);
    }).catch(function () {
      if (reqId === (uiState.moviesReqId || 1)) {
        uiState.moviesLoadingMore = false;
      }
    });
  }

  function getDisplayedMovies() {
    var filter = uiState.moviesFilter;
    var useLocal = (filter === "all" || filter === "popular") && !uiState.moviesYear;
    var list = filterItemsForActiveProfile(useLocal ? api.state.movies.slice() : uiState.moviesPageItems.slice());
    if (uiState.moviesSort === "rating") {
      list.sort(function (a, b) {
        var ra = parseFloat(a.imdbRating || 0);
        var rb = parseFloat(b.imdbRating || 0);
        if (rb !== ra) return rb - ra;
        return (b.year || 0) - (a.year || 0);
      });
    } else if (uiState.moviesSort === "newest") {
      list.sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
    } else if (uiState.moviesSort === "alpha") {
      list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    }
    return list;
  }

  function renderMoviesFilters() {
    var bar = document.getElementById("movies-filter-bar");
    if (!bar) return;
    var quick = [
      { id: "all", label: t("all") },
      { id: "popular", label: t("mostPopular") },
      { id: "year_curr", label: t("releasesYear", { year: cfg.CURRENT_YEAR }) },
      { id: "year_prev", label: "Estrenos " + (cfg.CURRENT_YEAR - 1) }
    ];

    bar.innerHTML = "";
    quick.forEach(function (c) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip-btn focusable " + (uiState.moviesFilter === c.id ? "is-active" : "");
      btn.textContent = c.label;
      btn.onclick = function () {
        uiState.moviesFilter = c.id;
        renderMoviesFilters();
        loadMoviesByFilter(true);
      };
      bar.appendChild(btn);
    });

    var activeGenreLabel = cfg.GENRE_LABELS[uiState.moviesFilter];
    var genreBtn = document.createElement("button");
    genreBtn.type = "button";
    genreBtn.id = "movies-open-categories-btn";
    genreBtn.className = "chip-btn focusable " + (activeGenreLabel ? "is-active" : "");
    genreBtn.innerHTML = cfg.ICONS.grid + "<span>" + (activeGenreLabel ? ("Género: " + activeGenreLabel) : ("Géneros (" + cfg.GENRES.length + ")")) + " &#9662;</span>";
    genreBtn.onclick = openCategoriesModal;
    bar.appendChild(genreBtn);

    var surpriseBtn = document.createElement("button");
    surpriseBtn.type = "button";
    surpriseBtn.className = "chip-btn focusable";
    surpriseBtn.innerHTML = cfg.ICONS.sparkles + "<span>¿Qué veo hoy?</span>";
    surpriseBtn.onclick = openSurprisePick;
    bar.appendChild(surpriseBtn);
  }

  function openCategoriesModal() {
    var modal = document.getElementById("modal-categories");
    var grid = document.getElementById("categories-modal-grid");
    if (!modal || !grid) return;
    if (global.OpenPlayerNav && global.OpenPlayerNav.rememberOpener) {
      global.OpenPlayerNav.rememberOpener();
    }
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }

    var totals = api.state.genreTotals || {};
    var entries = [
      { id: "all", label: "Todas las Películas" },
      { id: "popular", label: "Top 10 Tendencias" },
      { id: "year_curr", label: "Estrenos " + cfg.CURRENT_YEAR },
      { id: "year_prev", label: "Estrenos " + (cfg.CURRENT_YEAR - 1) }
    ];
    cfg.GENRES.forEach(function (g) {
      var cnt = totals[g.slug];
      entries.push({ id: g.slug, label: g.labelEs + (cnt ? (" (" + cnt + ")") : "") });
    });

    grid.innerHTML = "";
    entries.forEach(function (c) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cat-modal-btn focusable " + (uiState.moviesFilter === c.id ? "is-active" : "");
      btn.textContent = c.label;
      btn.onclick = function () {
        uiState.moviesFilter = c.id;
        modal.classList.remove("is-open");
        if (uiState.activeView !== "movies") {
          navigateTo("movies");
        } else {
          renderMoviesFilters();
          loadMoviesByFilter(true);
        }
      };
      grid.appendChild(btn);
    });

    [
      { view: "anime", label: "Biblioteca Anime (976)" },
      { view: "novels", label: "Biblioteca Novelas (46)" },
      { view: "series", label: "Biblioteca Series (1,111)" }
    ].forEach(function (lib) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "cat-modal-btn focusable";
      b.style.borderColor = "rgba(56, 189, 248, 0.45)";
      b.textContent = lib.label;
      b.onclick = function () {
        modal.classList.remove("is-open");
        navigateTo(lib.view);
      };
      grid.appendChild(b);
    });

    modal.classList.add("is-open");
    var first = grid.querySelector(".cat-modal-btn");
    if (first && global.OpenPlayerNav) {
      setTimeout(function () {
        if (modal.classList.contains("is-open") && global.OpenPlayerNav) {
          global.OpenPlayerNav.setFocus(first);
        }
      }, 80);
    }
  }

  function openSurprisePick() {
    var pool = filterItemsForActiveProfile(api.state.movies.length ? api.state.movies : api.state.series);
    if (!pool.length) {
      showToast("Cargando catálogo, intenta en unos segundos...", "info");
      return;
    }
    var recentPool = pool.filter(function (m) { return Number(m.year || 0) >= cfg.CURRENT_YEAR - 3; });
    var sourcePool = recentPool.length >= 10 ? recentPool : pool;
    var chosen = sourcePool[Math.floor(Math.random() * sourcePool.length)];
    if (chosen) openDetailModal(chosen);
  }

  function renderMoviesGrid(forceReset) {
    var grid = document.getElementById("movies-grid");
    var sentinel = document.getElementById("movies-sentinel");
    if (!grid) return;

    var list = getDisplayedMovies();
    var target = list.slice(0, uiState.moviesRenderCount);
    var sig = uiState.moviesFilter + "|" + uiState.moviesYear + "|" + uiState.moviesSort;

    if (forceReset || grid.dataset.sig !== sig || grid.children.length > target.length) {
      grid.innerHTML = "";
      grid.dataset.sig = sig;
    }

    var startIdx = grid.children.length;
    for (var i = startIdx; i < target.length; i++) {
      grid.appendChild(createPosterCard(target[i], {
        rank: uiState.moviesFilter === "popular" ? (i + 1) : 0
      }));
    }
    if (startIdx === 0 && target.length) updatePreviewPanel(target[0]);

    if (sentinel) {
      sentinel.textContent = list.length
        ? ("Mostrando " + target.length + " de " + list.length + " películas cargadas...")
        : "Cargando películas...";
    }

    if (!moviesObserver && sentinel && typeof IntersectionObserver === "function") {
      moviesObserver = new IntersectionObserver(function (entries) {
        if (!entries[0] || !entries[0].isIntersecting) return;
        if (uiState.activeView !== "movies") return;
        var step = isLowPowerMode() ? 21 : 28;
        if (uiState.moviesFilter === "all" || uiState.moviesFilter === "popular") {
          api.boostMoviesSync();
          if (uiState.moviesRenderCount < api.state.movies.length) {
            uiState.moviesRenderCount += step;
            renderMoviesGrid(false);
          }
        } else if (uiState.moviesCurrentPage <= uiState.moviesTotalPages) {
          uiState.moviesRenderCount += step;
          loadMoviesByFilter(false);
        }
      }, { rootMargin: "320px" });
      moviesObserver.observe(sentinel);
    }
  }

  /* --- Series View ------------------------------------------------------- */
  function renderSeriesFilters() {
    var bar = document.getElementById("series-filter-bar");
    if (!bar) return;
    var chips = [
      { id: "all", label: t("all") + " (" + api.state.series.length + ")" },
      { id: "popular", label: t("mostPopular") },
      { id: "year_curr", label: t("releasesYear", { year: cfg.CURRENT_YEAR }) },
      { id: "year_prev", label: "Estrenos " + (cfg.CURRENT_YEAR - 1) }
    ];
    bar.innerHTML = "";
    chips.forEach(function (c) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip-btn focusable " + (uiState.seriesFilter === c.id ? "is-active" : "");
      btn.textContent = c.label;
      btn.onclick = function () {
        uiState.seriesFilter = c.id;
        uiState.seriesRenderCount = isLowPowerMode() ? 21 : 28;
        renderSeriesFilters();
        renderSeriesGrid(true);
      };
      bar.appendChild(btn);
    });
  }

  function renderSeriesGrid(forceReset) {
    var grid = document.getElementById("series-grid");
    var sentinel = document.getElementById("series-sentinel");
    if (!grid) return;

    var list = filterItemsForActiveProfile(api.state.series.slice());
    if (uiState.seriesFilter === "year_curr") list = list.filter(function (s) { return Number(s.year) === cfg.CURRENT_YEAR; });
    else if (uiState.seriesFilter === "year_prev") list = list.filter(function (s) { return Number(s.year) === cfg.CURRENT_YEAR - 1; });
    if (uiState.seriesSort === "rating") {
      list.sort(function (a, b) { return parseFloat(b.imdbRating || 0) - parseFloat(a.imdbRating || 0); });
    } else if (uiState.seriesSort === "newest") list.sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
    else if (uiState.seriesSort === "alpha") list.sort(function (a, b) { return a.name.localeCompare(b.name); });

    var target = list.slice(0, uiState.seriesRenderCount);
    var sig = uiState.seriesFilter + "|" + uiState.seriesSort;
    if (forceReset || grid.dataset.sig !== sig || grid.children.length > target.length) {
      grid.innerHTML = "";
      grid.dataset.sig = sig;
    }

    var startIdx = grid.children.length;
    for (var i = startIdx; i < target.length; i++) {
      grid.appendChild(createPosterCard(target[i], {
        rank: uiState.seriesFilter === "popular" ? (i + 1) : 0
      }));
    }
    if (startIdx === 0 && target.length) updatePreviewPanel(target[0]);

    if (sentinel) {
      sentinel.textContent = "Mostrando " + target.length + " de " + list.length + " series indexadas";
    }

    if (!seriesObserver && sentinel && typeof IntersectionObserver === "function") {
      seriesObserver = new IntersectionObserver(function (entries) {
        if (!entries[0] || !entries[0].isIntersecting) return;
        if (uiState.activeView !== "series") return;
        api.boostSeriesSync();
        var step = isLowPowerMode() ? 21 : 28;
        if (uiState.seriesRenderCount < list.length) {
          uiState.seriesRenderCount += step;
          renderSeriesGrid(false);
        }
      }, { rootMargin: "320px" });
      seriesObserver.observe(sentinel);
    }
  }

  /* --- Anime & Novelas Views --------------------------------------------- */
  function renderAnimeFilters() {
    var bar = document.getElementById("anime-filter-bar");
    if (!bar) return;
    var chips = [
      { id: "all", label: t("all") + " (" + api.state.animes.length + ")" },
      { id: "year_curr", label: t("releasesYear", { year: cfg.CURRENT_YEAR }) },
      { id: "year_prev", label: "Estrenos " + (cfg.CURRENT_YEAR - 1) },
      { id: "recent", label: "2020 - " + cfg.CURRENT_YEAR }
    ];
    bar.innerHTML = "";
    chips.forEach(function (c) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip-btn focusable " + (uiState.animeFilter === c.id ? "is-active" : "");
      btn.textContent = c.label;
      btn.onclick = function () {
        uiState.animeFilter = c.id;
        uiState.animeRenderCount = isLowPowerMode() ? 21 : 28;
        renderAnimeFilters();
        renderAnimeGrid(true);
      };
      bar.appendChild(btn);
    });
  }

  function renderAnimeGrid(forceReset) {
    var grid = document.getElementById("anime-grid");
    var sentinel = document.getElementById("anime-sentinel");
    if (!grid) return;

    var list = api.state.animes.slice();
    if (uiState.animeFilter === "year_curr") list = list.filter(function (a) { return Number(a.year) === cfg.CURRENT_YEAR; });
    else if (uiState.animeFilter === "year_prev") list = list.filter(function (a) { return Number(a.year) === cfg.CURRENT_YEAR - 1; });
    else if (uiState.animeFilter === "recent") list = list.filter(function (a) { return Number(a.year) >= 2020; });

    if (uiState.animeSort === "rating") {
      list.sort(function (a, b) { return parseFloat(b.imdbRating || 0) - parseFloat(a.imdbRating || 0); });
    } else if (uiState.animeSort === "newest") list.sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
    else if (uiState.animeSort === "alpha") list.sort(function (a, b) { return a.name.localeCompare(b.name); });

    var target = list.slice(0, uiState.animeRenderCount);
    var sig = uiState.animeFilter + "|" + uiState.animeSort;
    if (forceReset || grid.dataset.sig !== sig || grid.children.length > target.length) {
      grid.innerHTML = "";
      grid.dataset.sig = sig;
    }

    var startIdx = grid.children.length;
    for (var i = startIdx; i < target.length; i++) {
      grid.appendChild(createPosterCard(target[i]));
    }
    if (startIdx === 0 && target.length) updatePreviewPanel(target[0]);

    if (sentinel) {
      sentinel.textContent = "Mostrando " + target.length + " de " + list.length + " animes cargados (976 totales en catálogo)";
    }

    if (!animeObserver && sentinel && typeof IntersectionObserver === "function") {
      animeObserver = new IntersectionObserver(function (entries) {
        if (!entries[0] || !entries[0].isIntersecting) return;
        if (uiState.activeView !== "anime") return;
        api.boostAnimesSync();
        var step = isLowPowerMode() ? 21 : 28;
        if (uiState.animeRenderCount < api.state.animes.length) {
          uiState.animeRenderCount += step;
          renderAnimeGrid(false);
        }
      }, { rootMargin: "320px" });
      animeObserver.observe(sentinel);
    }
  }

  function renderNovelsFilters() {
    var bar = document.getElementById("novels-filter-bar");
    if (!bar) return;
    var chips = [
      { id: "all", label: "Todas (" + api.state.novels.length + ")" },
      { id: "recent", label: "Recientes (2018+)" },
      { id: "classic", label: "Clásicas" }
    ];
    bar.innerHTML = "";
    chips.forEach(function (c) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip-btn focusable " + (uiState.novelsFilter === c.id ? "is-active" : "");
      btn.textContent = c.label;
      btn.onclick = function () {
        uiState.novelsFilter = c.id;
        renderNovelsFilters();
        renderNovelsGrid(true);
      };
      bar.appendChild(btn);
    });
  }

  function renderNovelsGrid(forceReset) {
    var grid = document.getElementById("novels-grid");
    var sentinel = document.getElementById("novels-sentinel");
    if (!grid) return;

    var list = api.state.novels.slice();
    if (uiState.novelsFilter === "recent") list = list.filter(function (n) { return Number(n.year) >= 2018; });
    else if (uiState.novelsFilter === "classic") list = list.filter(function (n) { return !n.year || Number(n.year) < 2018; });

    if (uiState.novelsSort === "rating") {
      list.sort(function (a, b) { return parseFloat(b.imdbRating || 0) - parseFloat(a.imdbRating || 0); });
    } else if (uiState.novelsSort === "newest") list.sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
    else if (uiState.novelsSort === "alpha") list.sort(function (a, b) { return a.name.localeCompare(b.name); });

    var sig = uiState.novelsFilter + "|" + uiState.novelsSort + "|" + list.length;
    if (forceReset || grid.dataset.sig !== sig) {
      grid.innerHTML = "";
      grid.dataset.sig = sig;
      list.forEach(function (it) { grid.appendChild(createPosterCard(it)); });
      if (list.length) updatePreviewPanel(list[0]);
    }
    if (sentinel) {
      sentinel.textContent = "Mostrando " + list.length + " novelas completas";
    }
  }

  /* --- Live TV 3-Panel View (32+ Categories, Favoritos TV & Live EPG) --- */
  function getMergedFavoriteChannels() {
    var chList = store.getFavoriteChannels ? store.getFavoriteChannels() : [];
    var legacy = (store.getFavorites ? store.getFavorites() : []).filter(function (f) { return f && f.kind === "channel"; });
    var seen = Object.create(null);
    var out = [];
    chList.concat(legacy).forEach(function (c) {
      if (!c) return;
      var k = String(c.streamUrl || c.embed || c.id || c.name || "");
      if (!k || seen[k]) return;
      seen[k] = true;
      out.push(c);
    });
    return out;
  }

  function updateMiniEpgProgress(ch) {
    var titleEl = document.getElementById("mini-epg-title");
    var metaEl = document.getElementById("mini-epg-meta");
    var fillEl = document.getElementById("mini-epg-progress-fill");
    if (!ch) return;
    var now = new Date();
    var min = now.getMinutes();
    var slotStartMin = min < 30 ? 0 : 30;
    var startDt = new Date(now.getTime());
    startDt.setMinutes(slotStartMin, 0, 0);
    var endDt = new Date(startDt.getTime() + 30 * 60000);
    function fmtHm(d) {
      var h = d.getHours();
      var m = d.getMinutes();
      return (h < 10 ? "0" + h : "" + h) + ":" + (m < 10 ? "0" + m : "" + m);
    }
    var pct = Math.max(5, Math.min(96, Math.round(((min - slotStartMin) / 30) * 100)));
    if (titleEl) titleEl.textContent = ch.name;
    if (metaEl) {
      metaEl.textContent = (ch.categoryName || ch.category || "TV") + " · Emisión en curso (" + fmtHm(startDt) + " - " + fmtHm(endDt) + ") · " + (ch.streamUrl ? "HLS Directo" : "Embed");
    }
    if (fillEl) fillEl.style.width = pct + "%";
  }

  function getChannelsForLiveCategory(catId) {
    if (catId === "ALL_LOADED") return Promise.resolve(api.getAllChannels());
    if (catId === "fav_channels" || catId === "FAV") return Promise.resolve(getMergedFavoriteChannels());
    if (catId === "OPENPLAYER_API") return Promise.resolve(api.state.apiChannels || []);
    if (catId === "ANIME_LIVE") return api.getAnimeLiveChannels();
    if (catId === "M3U_USER") return Promise.resolve(api.state.m3uChannels || []);
    return api.fetchIptvCategoryChannels(catId);
  }

  function renderLiveView() {
    var catHost = document.getElementById("live-categories-list");
    var chHost = document.getElementById("live-channels-list");
    if (!catHost || !chHost) return;

    var iptvCats = api.state.iptvCategories || cfg.STATIC_IPTV_CATEGORIES;
    var favCount = getMergedFavoriteChannels().length;

    catHost.innerHTML = "";

    function appendGroupLabel(label) {
      var div = document.createElement("div");
      div.className = "live-group-label";
      div.textContent = label;
      catHost.appendChild(div);
    }

    function appendCatButton(id, name, count) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "live-cat-btn focusable " + (uiState.liveCategory === id ? "is-active" : "");
      btn.innerHTML = "<span>" + name + "</span>" + (count !== null && count !== undefined ? ('<span class="live-cat-count">' + count + "</span>") : "");
      btn.onclick = function () {
        uiState.liveCategory = id;
        uiState.liveRenderLimit = 80;
        renderLiveView();
      };
      catHost.appendChild(btn);
    }

    appendCatButton("fav_channels", "Favoritos TV", favCount);
    appendCatButton("featured_hd", "Destacados HD", (api.state.iptvByCat.featured_hd || []).length || 9);
    appendCatButton("OPENPLAYER_API", "OpenPlayer TV", api.state.apiChannels.length);
    appendCatButton("ANIME_LIVE", "Anime 24/7 (1080p)", null);
    appendCatButton("M3U_USER", "Listas M3U Propias", api.state.m3uChannels.length);
    appendCatButton("ALL_LOADED", "Todos (Cargados)", api.getAllChannels().length);

    var groups = [
      { key: "thematic", label: "Temáticos 24/7" },
      { key: "latam", label: "Latinoamérica y Español" },
      { key: "intl", label: "Internacional" }
    ];
    groups.forEach(function (grp) {
      var items = iptvCats.filter(function (c) { return c.group === grp.key; });
      if (!items.length) return;
      appendGroupLabel(grp.label);
      items.forEach(function (c) {
        var memList = api.state.iptvByCat[c.id];
        var cnt = memList ? memList.length : (c.cachedCount || null);
        appendCatButton(c.id, c.name, cnt);
      });
    });

    chHost.innerHTML = '<div style="padding:18px;color:var(--muted);font-size:13px;">Cargando canales de la categoría...</div>';

    getChannelsForLiveCategory(uiState.liveCategory).then(function (channels) {
      var list = sortAndFilterDeadChannels(channels || []);
      if (uiState.liveSearch) {
        var q = uiState.liveSearch.toLowerCase();
        list = list.filter(function (ch) {
          return ch.name.toLowerCase().indexOf(q) !== -1 || ch.category.toLowerCase().indexOf(q) !== -1;
        });
      }

      chHost.innerHTML = "";
      if (!list.length) {
        chHost.innerHTML = '<div style="padding:18px;color:var(--muted);font-size:13px;">No hay canales en esta categoría.</div>';
        return;
      }

      var visible = list.slice(0, uiState.liveRenderLimit);
      visible.forEach(function (ch, idx) {
        var isPlaying = uiState.activeChannel && uiState.activeChannel.id === ch.id;
        var isDead = store.isChannelDead(ch);
        var row = document.createElement("button");
        row.type = "button";
        row.className = "channel-row focusable " + (isPlaying ? "is-playing" : "") + (isDead ? " dead-channel-row" : "");
        row.innerHTML =
          '<span class="channel-num">' + (idx + 1) + "</span>" +
          '<img class="channel-logo" src="' + (ch.img || api.makeChannelBadgeSvg(ch.name, ch.category)) + '" alt="" referrerpolicy="no-referrer">' +
          '<div class="channel-meta"><div class="channel-name">' + ch.name + '</div><div class="channel-cat-label">' + ch.category + " · " + (ch.categoryName || ch.source) + (isDead ? " · Caído" : "") + "</div></div>" +
          (isPlaying ? '<span class="eq-bars"><span></span><span></span><span></span></span>' : "");
        var imgEl = row.querySelector("img");
        if (imgEl) imgEl.onerror = function () { imgEl.src = api.makeChannelBadgeSvg(ch.name, ch.category); };

        row.onclick = function () {
          if (uiState.activeChannel && uiState.activeChannel.id === ch.id) {
            eng.openChannelFullscreen(ch, list, idx);
          } else {
            selectLiveMiniChannel(ch, list, idx, true);
          }
        };
        row.ondblclick = function () { eng.openChannelFullscreen(ch, list, idx); };
        chHost.appendChild(row);
      });

      if (list.length > visible.length) {
        var moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "btn-secondary focusable";
        moreBtn.style.marginTop = "8px";
        moreBtn.textContent = "Mostrar más canales (" + (list.length - visible.length) + " restantes)";
        moreBtn.onclick = function () {
          uiState.liveRenderLimit += 100;
          renderLiveView();
        };
        chHost.appendChild(moreBtn);
      }

      if (!uiState.activeChannel && visible.length) {
        selectLiveMiniChannel(visible[0], list, 0, false);
      }
    });
  }

  function selectLiveMiniChannel(ch, filteredList, idx, fromUser) {
    uiState.activeChannel = ch;
    var titleEl = document.getElementById("mini-epg-title");
    var metaEl = document.getElementById("mini-epg-meta");
    var fullBtn = document.getElementById("mini-fullscreen-btn");
    var nextWorkBtn = document.getElementById("mini-next-working-btn");
    var reloadBtn = document.getElementById("mini-reload-btn");
    var muteBtn = document.getElementById("mini-mute-btn");
    var favBtn = document.getElementById("mini-fav-btn");

    updateMiniEpgProgress(ch);

    if (fullBtn) fullBtn.onclick = function () { eng.openChannelFullscreen(ch, filteredList, idx); };
    if (nextWorkBtn) {
      nextWorkBtn.onclick = function () {
        if (!filteredList || !filteredList.length) return;
        var nextIdx = (idx + 1) % filteredList.length;
        selectLiveMiniChannel(filteredList[nextIdx], filteredList, nextIdx, true);
      };
    }
    if (reloadBtn) reloadBtn.onclick = function () { eng.loadMiniChannel(ch, true); };
    if (muteBtn) {
      muteBtn.onclick = function () {
        var muted = eng.toggleMiniMute();
        muteBtn.innerHTML = (muted ? cfg.ICONS.mute : cfg.ICONS.audio) + "<span>" + (muted ? t("liveUnmute") : t("liveMute")) + "</span>";
      };
    }
    if (favBtn) {
      var isFavCh = store.isFavoriteChannel ? store.isFavoriteChannel(ch) : store.isFavorite(ch);
      favBtn.innerHTML = cfg.ICONS.heart + "<span>" + (isFavCh ? "En Favoritos" : "Favorito") + "</span>";
      favBtn.classList.toggle("is-active", !!isFavCh);
      favBtn.onclick = function () {
        var res = store.toggleFavoriteChannel ? store.toggleFavoriteChannel(ch) : store.toggleFavorite(ch);
        favBtn.innerHTML = cfg.ICONS.heart + "<span>" + (res.added ? "En Favoritos" : "Favorito") + "</span>";
        favBtn.classList.toggle("is-active", !!res.added);
        showToast(res.added ? "Canal fijado en Favoritos TV" : "Quitado de Favoritos TV", "info");
        renderLiveView();
      };
    }

    eng.loadMiniChannel(ch, !!fromUser);
    document.querySelectorAll(".is-focused").forEach(function (el) { el.classList.remove("is-focused"); });
    document.querySelectorAll("#live-channels-list .channel-row").forEach(function (n, i) {
      n.classList.toggle("is-playing", filteredList[i] && filteredList[i].id === ch.id);
    });
  }

  /* --- Search View (Expandable & Grouped by Category) -------------------- */
  function renderSearchView() {
    var q = uiState.searchQuery.trim();
    var barWrap = document.getElementById("search-bar-wrap");
    var clearBtn = document.getElementById("search-clear-btn");
    var discHost = document.getElementById("search-discovery-container");
    var resHost = document.getElementById("search-results-container");
    var status = document.getElementById("search-status-text");

    if (barWrap) barWrap.classList.toggle("is-expanded", q.length > 0);
    if (clearBtn) clearBtn.classList.toggle("hidden", q.length === 0);
    if (!discHost || !resHost) return;

    if (!q) {
      resHost.innerHTML = "";
      if (status) {
        status.textContent = "Explora por categoría o busca entre " + api.state.movies.length + " películas, " + api.state.series.length + " series, " + api.state.animes.length + " animes, " + api.state.novels.length + " novelas y TV en vivo";
      }

      discHost.innerHTML = "";
      var catBlock = document.createElement("div");
      catBlock.className = "search-discovery-block";
      catBlock.innerHTML = '<h2 class="rail-title" style="margin-bottom:12px;">' + t("channelCategories") + '</h2><div class="pill-grid" id="search-cat-chips"></div>';
      discHost.appendChild(catBlock);

      var chipsHost = catBlock.querySelector("#search-cat-chips");
      var quickTags = [
        { label: "Estrenos " + cfg.CURRENT_YEAR, action: function () { uiState.moviesFilter = "year_curr"; navigateTo("movies"); } },
        { label: "Anime (976)", action: function () { navigateTo("anime"); } },
        { label: "Novelas (46)", action: function () { navigateTo("novels"); } },
        { label: "Películas · Acción", action: function () { uiState.moviesFilter = "accion"; navigateTo("movies"); } },
        { label: "Películas · Comedia", action: function () { uiState.moviesFilter = "comedia"; navigateTo("movies"); } },
        { label: "Películas · Terror", action: function () { uiState.moviesFilter = "terror"; navigateTo("movies"); } },
        { label: "Películas · Ciencia Ficción", action: function () { uiState.moviesFilter = "ciencia-ficcion"; navigateTo("movies"); } },
        { label: "Películas · Animación", action: function () { uiState.moviesFilter = "animacion"; navigateTo("movies"); } },
        { label: "TV en Vivo · Anime 24/7", action: function () { uiState.liveCategory = "ANIME_LIVE"; navigateTo("live"); } },
        { label: "TV en Vivo · Cine 24/7", action: function () { uiState.liveCategory = "movies"; navigateTo("live"); } },
        { label: "TV en Vivo · Entretenimiento", action: function () { uiState.liveCategory = "entertainment"; navigateTo("live"); } },
        { label: "TV en Vivo · Infantil", action: function () { uiState.liveCategory = "kids"; navigateTo("live"); } },
        { label: "TV en Vivo · Comedia", action: function () { uiState.liveCategory = "comedy"; navigateTo("live"); } },
        { label: "TV en Vivo · Cocina", action: function () { uiState.liveCategory = "cooking"; navigateTo("live"); } },
        { label: "TV en Vivo · Deportes", action: function () { uiState.liveCategory = "sports"; navigateTo("live"); } },
        { label: "TV en Vivo · Noticias", action: function () { uiState.liveCategory = "news"; navigateTo("live"); } },
        { label: "TV en Vivo · Venezuela", action: function () { uiState.liveCategory = "ve"; navigateTo("live"); } },
        { label: "TV en Vivo · Argentina", action: function () { uiState.liveCategory = "ar"; navigateTo("live"); } }
      ];
      quickTags.forEach(function (qt) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "chip-btn focusable";
        b.textContent = qt.label;
        b.onclick = qt.action;
        chipsHost.appendChild(b);
      });

      var popBlock = document.createElement("div");
      popBlock.className = "search-discovery-block";
      popBlock.innerHTML = '<h2 class="rail-title" style="margin-bottom:12px;">' + t("popularSearches") + '</h2><div class="poster-grid" id="search-pop-grid"></div>';
      discHost.appendChild(popBlock);

      var popGrid = popBlock.querySelector("#search-pop-grid");
      var mixed = [].concat(
        (api.state.iptvByCat.featured_hd || []).slice(0, 3),
        api.state.movies.slice(0, 6),
        api.state.animes.slice(0, 5),
        api.state.series.slice(0, 4)
      );
      mixed.forEach(function (it) { popGrid.appendChild(createPosterCard(it)); });
      return;
    }

    discHost.innerHTML = "";
    var qLower = q.toLowerCase();

    var matchedMovies = api.state.movies.filter(function (m) {
      return m.name.toLowerCase().indexOf(qLower) !== -1 ||
        String(m.year || "").indexOf(qLower) !== -1 ||
        (m.genres || []).some(function (g) { return g.indexOf(qLower) !== -1 || (cfg.GENRE_LABELS[g] || "").toLowerCase().indexOf(qLower) !== -1; });
    });

    var matchedSeries = api.state.series.filter(function (s) {
      return s.name.toLowerCase().indexOf(qLower) !== -1 || String(s.year || "").indexOf(qLower) !== -1;
    });

    var matchedAnimes = api.state.animes.filter(function (a) {
      return a.name.toLowerCase().indexOf(qLower) !== -1 || String(a.year || "").indexOf(qLower) !== -1;
    });

    var matchedNovels = api.state.novels.filter(function (n) {
      return n.name.toLowerCase().indexOf(qLower) !== -1 || String(n.year || "").indexOf(qLower) !== -1;
    });

    var localChannels = api.getAllChannels().filter(function (ch) {
      return (ch.name + " " + ch.category + " " + (ch.categoryName || "")).toLowerCase().indexOf(qLower) !== -1;
    });
    var seenCh = Object.create(null);
    var matchedChannels = [];
    localChannels.concat(uiState.searchRemoteChannels).forEach(function (ch) {
      var key = ch.streamUrl || ch.embed || ch.name;
      if (!key || seenCh[key]) return;
      if ((ch.name + " " + ch.category + " " + (ch.categoryName || "")).toLowerCase().indexOf(qLower) === -1) return;
      seenCh[key] = true;
      matchedChannels.push(ch);
    });

    var totalFound = matchedChannels.length + matchedMovies.length + matchedSeries.length + matchedAnimes.length + matchedNovels.length;
    if (status) {
      status.textContent = totalFound + ' resultados para "' + q + '" (TV: ' + matchedChannels.length + " · Pelis: " + matchedMovies.length + " · Series: " + matchedSeries.length + " · Anime: " + matchedAnimes.length + " · Novelas: " + matchedNovels.length + ")";
    }

    resHost.innerHTML = "";
    if (!totalFound) {
      resHost.innerHTML = '<div style="padding:36px;text-align:center;color:var(--muted);">No hay coincidencias todavía para "' + q + '". Seguimos indexando el catálogo en segundo plano.</div>';
      return;
    }

    function renderGroup(groupKey, title, items) {
      if (!items.length) return;
      if (uiState.searchTab !== "all" && uiState.searchTab !== groupKey) return;

      var isFullTab = uiState.searchTab === groupKey;
      var expanded = isFullTab || !!uiState.searchExpanded[groupKey];
      var visibleCount = expanded ? Math.min(items.length, 160) : 10;

      var block = document.createElement("div");
      block.className = "search-group-block";

      var head = document.createElement("div");
      head.className = "search-group-header";
      head.innerHTML = '<h2 class="search-group-title"><span>' + title + '</span><span class="search-group-count">' + items.length + "</span></h2>";

      if (!isFullTab && items.length > 10) {
        var expBtn = document.createElement("button");
        expBtn.type = "button";
        expBtn.className = "chip-btn focusable";
        expBtn.textContent = expanded ? t("searchCollapse") : (t("searchExpandAll") + " (" + items.length + ")");
        expBtn.onclick = function () {
          uiState.searchExpanded[groupKey] = !uiState.searchExpanded[groupKey];
          renderSearchView();
        };
        head.appendChild(expBtn);
      }

      var grid = document.createElement("div");
      grid.className = "poster-grid";
      items.slice(0, visibleCount).forEach(function (it) {
        grid.appendChild(createPosterCard(it));
      });

      block.appendChild(head);
      block.appendChild(grid);
      resHost.appendChild(block);
    }

    renderGroup("live", "TV en Vivo · Canales", matchedChannels);
    renderGroup("movies", "Películas", matchedMovies);
    renderGroup("series", "Series", matchedSeries);
    renderGroup("anime", "Anime", matchedAnimes);
    renderGroup("novels", "Novelas", matchedNovels);
  }

  function triggerRemoteChannelSearch(query) {
    clearTimeout(remoteSearchTimer);
    if (!query || query.trim().length < 2) {
      uiState.searchRemoteChannels = [];
      return;
    }
    remoteSearchTimer = setTimeout(function () {
      api.searchAllChannelsRemote(query).then(function (list) {
        uiState.searchRemoteChannels = list || [];
        if (uiState.activeView === "search" && uiState.searchQuery.trim().toLowerCase() === query.trim().toLowerCase()) {
          renderSearchView();
        }
      });
    }, 220);
  }

  /* --- My List View ------------------------------------------------------ */
  function renderMyListView() {
    var favGrid = document.getElementById("mylist-fav-grid");
    var histGrid = document.getElementById("mylist-history-grid");
    if (!favGrid || !histGrid) return;

    var favs = store.getFavorites();
    favGrid.innerHTML = favs.length ? "" : '<p style="color:var(--muted);">Aún no tienes favoritos guardados.</p>';
    favs.forEach(function (f) { favGrid.appendChild(createPosterCard(f)); });

    var hist = store.getWatchHistory();
    histGrid.innerHTML = hist.length ? "" : '<p style="color:var(--muted);">Sin historial de reproducción reciente.</p>';
    hist.forEach(function (h) { histGrid.appendChild(createPosterCard(h, { progressPercent: h.percent || 15 })); });
  }

  /* --- Detail Modal (Netflix + Inline 1-Click Web Player + Seasons) --- */
  function isApkRuntime() {
    return !!(global.__OPENPLAYER_APK__ || (global.OpenPlayerAndroid && typeof global.OpenPlayerAndroid.triggerEmbedAutoPlay === "function"));
  }

  function shortServerName(id) {
    if (id === "vidfast") return "VidFast HD";
    if (id === "vidlink") return "VidLink HD";
    if (id === "vidprime") return "VidPrime HD";
    if (id === "openplayer") return "OpenPlayer";
    return "VidFast HD";
  }

  function clearDetailFailoverTimer() {
    if (detailFailoverTimer) {
      clearTimeout(detailFailoverTimer);
      detailFailoverTimer = null;
    }
  }

  function resolveDetailServerLaunch(item, epObj) {
    var srvPref = store.getSettings().preferredServer || "auto";
    var kind = (item && item.kind) || "movie";
    var season = epObj ? epObj.season : 1;
    var episode = epObj ? epObj.episode : 1;
    var fallbackEmbed = epObj ? epObj.embed : (item ? item.embed : "");
    if (srvPref === "auto") {
      var ranked = (cfg && typeof cfg.getRankedEmbedServers === "function")
        ? cfg.getRankedEmbedServers()
        : ["vidfast", "vidlink", "vidprime", "openplayer"];
      var activeAutoId = ranked[0] || "vidfast";
      var url = (cfg && typeof cfg.buildServerEmbedUrl === "function")
        ? cfg.buildServerEmbedUrl(activeAutoId, kind, item.id, season, episode, fallbackEmbed)
        : fallbackEmbed;
      return {
        srvPref: "auto",
        activeAutoId: activeAutoId,
        serverQueue: ranked.slice(1),
        url: url
      };
    }
    var directUrl = (cfg && typeof cfg.buildServerEmbedUrl === "function")
      ? cfg.buildServerEmbedUrl(srvPref, kind, item.id, season, episode, fallbackEmbed)
      : fallbackEmbed;
    return {
      srvPref: srvPref,
      activeAutoId: srvPref,
      serverQueue: [],
      url: directUrl
    };
  }

  function loadDetailInlineEmbed(rawUrl, opts) {
    var modal = document.getElementById("modal-detail");
    var iframe = document.getElementById("detail-embed-iframe");
    var subsBtn = document.getElementById("detail-subs-btn");
    if (!modal || !iframe || !rawUrl) return;
    opts = opts || {};
    var box = modal.querySelector(".nf-detail-box");
    var finalUrl = (eng && typeof eng.decorateEmbedUrl === "function") ? eng.decorateEmbedUrl(rawUrl) : rawUrl;
    clearDetailFailoverTimer();
    detailAutoSeq += 1;
    var seq = detailAutoSeq;
    uiState.detailActiveEmbedUrl = finalUrl;
    if (eng && typeof eng.stopHomeLivePlayer === "function") eng.stopHomeLivePlayer();
    if (eng && typeof eng.stopMiniPlayer === "function") eng.stopMiniPlayer();
    if (box) box.classList.add("is-inline-embed");

    var serverQueue = Array.isArray(opts.serverQueue) ? opts.serverQueue.slice() : [];
    function triggerNextFallback() {
      clearDetailFailoverTimer();
      if (seq !== detailAutoSeq) return;
      if (!modal.classList.contains("is-open") || !opts.item || !serverQueue.length) return;
      var nextSrvId = serverQueue.shift();
      var nextLabel = (cfg && typeof cfg.getEmbedServerLabel === "function")
        ? cfg.getEmbedServerLabel(nextSrvId)
        : shortServerName(nextSrvId);
      var nextUrl = (cfg && typeof cfg.buildServerEmbedUrl === "function")
        ? cfg.buildServerEmbedUrl(
            nextSrvId,
            opts.item.kind || "movie",
            opts.item.id,
            opts.epObj ? opts.epObj.season : 1,
            opts.epObj ? opts.epObj.episode : 1,
            opts.epObj ? opts.epObj.embed : opts.item.embed
          )
        : "";
      if (!nextUrl) {
        triggerNextFallback();
        return;
      }
      showToast("Cambiando automáticamente a " + nextLabel + "...", "info");
      renderDetailServerBar(opts.item, opts.epObj, nextSrvId);
      loadDetailInlineEmbed(nextUrl, {
        item: opts.item,
        epObj: opts.epObj,
        serverQueue: serverQueue
      });
    }

    iframe.onload = function () {
      if (seq === detailAutoSeq) clearDetailFailoverTimer();
    };
    iframe.onerror = function () {
      if (seq === detailAutoSeq && serverQueue.length) triggerNextFallback();
    };
    if (serverQueue.length && opts.item) {
      detailFailoverTimer = setTimeout(triggerNextFallback, 7000);
    }

    iframe.classList.remove("hidden");
    iframe.src = finalUrl;
    if (subsBtn) subsBtn.classList.add("hidden");
  }

  function renderDetailServerBar(item, epObj, activeAutoId) {
    var bar = document.getElementById("detail-server-bar");
    if (!bar || !item) return;
    var servers = Array.isArray(cfg.EMBED_SERVERS) ? cfg.EMBED_SERVERS : [];
    var activeSrv = store.getSettings().preferredServer || "auto";
    var bestId = activeAutoId || ((cfg && typeof cfg.getBestEmbedServerId === "function") ? cfg.getBestEmbedServerId() : "vidfast");
    bar.innerHTML = "";
    servers.forEach(function (srv) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "nf-server-pill focusable " + (srv.id === activeSrv ? "is-active" : "");
      if (srv.id === "auto") {
        b.textContent = (activeSrv === "auto") ? ("Auto (" + shortServerName(bestId) + ")") : srv.label;
      } else {
        b.textContent = srv.label;
      }
      b.setAttribute("aria-pressed", srv.id === activeSrv ? "true" : "false");
      b.onclick = function () {
        store.updateSettings({ preferredServer: srv.id });
        if (srv.id === "auto") {
          var launchAuto = resolveDetailServerLaunch(item, epObj);
          renderDetailServerBar(item, epObj, launchAuto.activeAutoId);
          if (!isApkRuntime() && launchAuto.url) {
            loadDetailInlineEmbed(launchAuto.url, {
              item: item,
              epObj: epObj,
              serverQueue: launchAuto.serverQueue
            });
          }
          showToast("Modo automático activo: " + shortServerName(launchAuto.activeAutoId), "info");
          return;
        }
        renderDetailServerBar(item, epObj, srv.id);
        var url = cfg.buildServerEmbedUrl(
          srv.id,
          item.kind || "movie",
          item.id,
          epObj ? epObj.season : 1,
          epObj ? epObj.episode : 1,
          epObj ? epObj.embed : item.embed
        );
        if (!isApkRuntime() && url) {
          loadDetailInlineEmbed(url);
        }
        showToast("Fuente seleccionada: " + srv.label, "info");
      };
      bar.appendChild(b);
    });
  }

  function clearDetailInlineEmbed() {
    var modal = document.getElementById("modal-detail");
    var iframe = document.getElementById("detail-embed-iframe");
    var subsBtn = document.getElementById("detail-subs-btn");
    clearDetailFailoverTimer();
    detailAutoSeq += 1;
    uiState.detailActiveEmbedUrl = "";
    if (iframe) {
      iframe.onload = null;
      iframe.onerror = null;
      iframe.src = "about:blank";
      iframe.classList.add("hidden");
    }
    if (modal) {
      var box = modal.querySelector(".nf-detail-box");
      if (box) box.classList.remove("is-inline-embed");
    }
    if (subsBtn) subsBtn.classList.remove("hidden");
  }

  function closeDetailModal() {
    var modal = document.getElementById("modal-detail");
    var tBox = document.getElementById("detail-trailer-box");
    clearDetailInlineEmbed();
    if (tBox) {
      tBox.innerHTML = "";
      tBox.classList.add("hidden");
    }
    if (modal) modal.classList.remove("is-open");
    if (uiState.activeView === "home") renderHomeView();
    if (uiState.activeView === "mylist") renderMyListView();
    resumeActiveLiveView();
    if (global.OpenPlayerNav && global.OpenPlayerNav.restoreOpenerFocus) {
      global.OpenPlayerNav.restoreOpenerFocus();
    }
  }

  function renderRatingStrip(ratingRow, item, meta) {
    if (!ratingRow) return;
    ratingRow.innerHTML = "";
    var score = (meta && meta.imdbRating) || item.imdbRating;
    var scoreEl = document.createElement("span");
    scoreEl.className = "nf-match-score";
    scoreEl.innerHTML = cfg.ICONS.star;
    var scoreTxt = document.createElement("span");
    scoreTxt.textContent = score ? (score + "/10 IMDb") : "Estreno HD";
    scoreEl.appendChild(scoreTxt);
    ratingRow.appendChild(scoreEl);

    if (item.year) {
      var yrEl = document.createElement("span");
      yrEl.textContent = String(item.year);
      ratingRow.appendChild(yrEl);
    }
    if (meta && meta.runtime) {
      var rtEl = document.createElement("span");
      rtEl.textContent = String(meta.runtime);
      ratingRow.appendChild(rtEl);
    }
    var hdEl = document.createElement("span");
    hdEl.className = "nf-hd-box";
    hdEl.textContent = "Full HD";
    ratingRow.appendChild(hdEl);

    var kindEl = document.createElement("span");
    kindEl.textContent = formatTypeLabel(item);
    ratingRow.appendChild(kindEl);
  }

  function appendAsideRow(container, label, value) {
    if (!container || !value) return;
    var row = document.createElement("div");
    row.className = "nf-meta-aside-item";
    var lbl = document.createElement("span");
    lbl.className = "nf-meta-label";
    lbl.textContent = label + ":";
    var val = document.createElement("span");
    val.textContent = " " + value;
    row.appendChild(lbl);
    row.appendChild(val);
    container.appendChild(row);
  }

  function decodeHtmlEntities(str) {
    if (!str) return "";
    return String(str)
      .replace(/&apos;|&#0*39;|&#x0*27;/gi, "'")
      .replace(/&quot;|&#0*34;|&#x0*22;/gi, '"')
      .replace(/&amp;|&#0*38;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ")
      .replace(/&#(\d+);/g, function (_m, dec) {
        var code = parseInt(dec, 10);
        return (code > 0 && code < 65535) ? String.fromCharCode(code) : _m;
      });
  }

  function renderCreditsList(creditsEl, meta, item, seriesDetail) {
    if (!creditsEl) return;
    creditsEl.innerHTML = "";
    if (meta && Array.isArray(meta.cast) && meta.cast.length) {
      appendAsideRow(creditsEl, "Elenco", meta.cast.slice(0, 6).map(decodeHtmlEntities).join(", "));
    }
    var rawGenres = (meta && Array.isArray(meta.genres) && meta.genres.length)
      ? meta.genres
      : (seriesDetail && Array.isArray(seriesDetail.genres) && seriesDetail.genres.length ? seriesDetail.genres : item.genres);
    if (Array.isArray(rawGenres) && rawGenres.length) {
      var gText = rawGenres.map(function (g) { return cfg.GENRE_LABELS[g] || g; }).join(", ");
      appendAsideRow(creditsEl, "Géneros", gText);
    }
    if (meta && Array.isArray(meta.director) && meta.director.length) {
      appendAsideRow(creditsEl, "Dirección", meta.director.map(decodeHtmlEntities).join(", "));
    }
    if (!creditsEl.children.length) {
      appendAsideRow(creditsEl, "Categoría", formatTypeLabel(item) + (item.year ? (" (" + item.year + ")") : ""));
    }
  }

  function renderSimilarTitles(item) {
    var sec = document.getElementById("detail-similar-section");
    var grid = document.getElementById("detail-similar-grid");
    if (!sec || !grid) return;
    if (!item || item.kind !== "movie") {
      sec.classList.add("hidden");
      grid.innerHTML = "";
      return;
    }
    var pool = filterItemsForActiveProfile(api.state.movies || []);
    var baseGenres = Array.isArray(item.genres) ? item.genres : [];
    var scored = [];
    for (var i = 0; i < pool.length; i++) {
      var cand = pool[i];
      if (!cand || cand.id === item.id) continue;
      var s = 0;
      if (Array.isArray(cand.genres) && baseGenres.length) {
        for (var j = 0; j < cand.genres.length; j++) {
          if (baseGenres.indexOf(cand.genres[j]) !== -1) s += 3;
        }
      }
      if (item.year && cand.year && Math.abs(Number(item.year) - Number(cand.year)) <= 2) {
        s += 1;
      }
      if (s > 0 || scored.length < 18) {
        scored.push({ item: cand, score: s });
      }
      if (scored.length >= 40) break;
    }
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return Number(b.item.year || 0) - Number(a.item.year || 0);
    });
    var picks = scored.slice(0, 6);
    if (!picks.length) {
      sec.classList.add("hidden");
      grid.innerHTML = "";
      return;
    }
    sec.classList.remove("hidden");
    grid.innerHTML = "";
    picks.forEach(function (entry) {
      var sim = entry.item;
      var card = document.createElement("button");
      card.type = "button";
      card.className = "nf-similar-card focusable";
      var simGenre = (Array.isArray(sim.genres) && sim.genres.length)
        ? sim.genres.slice(0, 2).map(function (g) { return cfg.GENRE_LABELS[g] || g; }).join(" · ")
        : formatTypeLabel(sim);
      card.innerHTML =
        '<div class="nf-similar-thumb"><img alt="">' +
        (sim.year ? '<span class="nf-similar-year">' + sim.year + "</span>" : "") +
        "</div>" +
        '<div class="nf-similar-info">' +
        '<div class="nf-similar-name"></div>' +
        '<div class="nf-similar-meta"></div>' +
        "</div>";
      card.querySelector(".nf-similar-name").textContent = sim.name || "";
      card.querySelector(".nf-similar-meta").textContent = simGenre;
      api.attachImageWithFallback(card.querySelector("img"), sim);
      card.onclick = function () { openDetailModal(sim); };
      grid.appendChild(card);
    });
  }

  function applyDetailMetaUI(item, badgesEl, heroEl, ratingRow, synEl, creditsEl, trailerBtn, trailerBox) {
    if (!uiState.detailItem || uiState.detailItem.id !== item.id) return;
    api.fetchMediaMetadata(item).then(function (meta) {
      if (!meta || !uiState.detailItem || uiState.detailItem.id !== item.id) return;

      if (heroEl && (meta.backdrop || item.backdrop || item.img)) {
        heroEl.style.backgroundImage = 'url("' + (meta.backdrop || item.backdrop || item.img) + '")';
      }

      renderRatingStrip(ratingRow, item, meta);

      if (badgesEl && Array.isArray(meta.genres) && meta.genres.length) {
        var baseHtml = "";
        meta.genres.forEach(function (g) {
          baseHtml += '<span class="badge-pill is-muted">' + (cfg.GENRE_LABELS[g] || g) + "</span>";
        });
        badgesEl.innerHTML = baseHtml;
      }

      if (synEl) {
        synEl.textContent = decodeHtmlEntities(meta.synopsisEs || "Sin sinopsis disponible en español.");
      }

      renderCreditsList(creditsEl, meta, item, uiState.detailSeriesData);

      if (trailerBtn && trailerBox) {
        if (meta.trailerYoutubeId) {
          trailerBtn.classList.remove("hidden");
          trailerBtn.textContent = "Ver Tráiler";
          trailerBtn.onclick = function () {
            if (!trailerBox.classList.contains("hidden")) {
              trailerBox.innerHTML = "";
              trailerBox.classList.add("hidden");
              trailerBtn.textContent = "Ver Tráiler";
              if (!isApkRuntime() && uiState.detailActiveEmbedUrl) {
                var iframeRestore = document.getElementById("detail-embed-iframe");
                if (iframeRestore) {
                  iframeRestore.classList.remove("hidden");
                  iframeRestore.src = uiState.detailActiveEmbedUrl;
                }
              }
              return;
            }
            var iframeCur = document.getElementById("detail-embed-iframe");
            if (iframeCur && !iframeCur.classList.contains("hidden")) {
              iframeCur.src = "about:blank";
            }
            var ytId = encodeURIComponent(meta.trailerYoutubeId);
            trailerBox.innerHTML = '<iframe src="https://www.youtube.com/embed/' + ytId + '?autoplay=1&rel=0" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>';
            trailerBox.classList.remove("hidden");
            trailerBtn.textContent = "Ocultar Tráiler";
          };
        } else {
          trailerBtn.classList.add("hidden");
        }
      }
    });
  }

  function openDetailModal(item) {
    var modal = document.getElementById("modal-detail");
    if (!modal || !item) return;
    if (!modal.classList.contains("is-open") && global.OpenPlayerNav && global.OpenPlayerNav.rememberOpener) {
      global.OpenPlayerNav.rememberOpener();
    }
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    clearDetailInlineEmbed();
    uiState.detailItem = item;
    uiState.detailSeriesData = null;

    var box = modal.querySelector(".nf-detail-box");
    if (box) box.scrollTop = 0;

    var hero = document.getElementById("detail-hero-bg");
    var kicker = document.getElementById("detail-type-kicker");
    var title = document.getElementById("detail-title");
    var ratingRow = document.getElementById("detail-rating-row");
    var badges = document.getElementById("detail-badges");
    var synEl = document.getElementById("detail-synopsis");
    var creditsEl = document.getElementById("detail-credits");
    var trailerBtn = document.getElementById("detail-trailer-btn");
    var trailerBox = document.getElementById("detail-trailer-box");
    var playBtn = document.getElementById("detail-play-btn");
    var favBtn = document.getElementById("detail-fav-btn");
    var subsBtn = document.getElementById("detail-subs-btn");
    var seasonsWrap = document.getElementById("detail-seasons-section");
    var seasonsTabs = document.getElementById("detail-season-tabs");
    var episodesGrid = document.getElementById("detail-episodes-grid");

    if (hero) hero.style.backgroundImage = (item.backdrop || item.img) ? ('url("' + (item.backdrop || item.img) + '")') : "none";
    if (kicker) kicker.textContent = "BORA STREAMING · " + formatTypeLabel(item).toUpperCase();
    if (title) title.textContent = item.name || "";
    renderRatingStrip(ratingRow, item, null);
    if (badges) {
      var initGenres = Array.isArray(item.genres) ? item.genres : [];
      badges.innerHTML = initGenres.map(function (g) {
        return '<span class="badge-pill is-muted">' + (cfg.GENRE_LABELS[g] || g) + "</span>";
      }).join("");
    }
    if (synEl) synEl.textContent = decodeHtmlEntities(item.synopsisEs || "Buscando sinopsis en español y datos de internet...");
    renderCreditsList(creditsEl, null, item, null);
    if (trailerBtn) trailerBtn.classList.add("hidden");
    if (trailerBox) {
      trailerBox.innerHTML = "";
      trailerBox.classList.add("hidden");
    }

    function syncFavBtnState(added) {
      favBtn.innerHTML = added ? cfg.ICONS.check : cfg.ICONS.plus;
      favBtn.classList.toggle("is-added", !!added);
      favBtn.setAttribute("aria-label", added ? t("inMyList") : t("addMyList"));
      favBtn.title = added ? t("inMyList") : t("addMyList");
    }
    syncFavBtnState(store.isFavorite(item));
    favBtn.onclick = function () {
      var res = store.toggleFavorite(item);
      syncFavBtnState(res.added);
      showToast(res.added ? "Agregado a Mi Lista" : "Quitado de Mi Lista", "success");
    };

    if (subsBtn) {
      subsBtn.textContent = "CC: " + (store.getSettings().subtitlesEnabled ? "ON" : "OFF");
    }

    modal.classList.add("is-open");
    applyDetailMetaUI(item, badges, hero, ratingRow, synEl, creditsEl, trailerBtn, trailerBox);

    if (item.kind === "tv" || item.kind === "anime" || item.kind === "novel") {
      seasonsWrap.classList.remove("hidden");
      seasonsTabs.innerHTML = "";
      episodesGrid.innerHTML = '<div style="color:var(--muted);">Cargando temporadas y capítulos...</div>';
      renderSimilarTitles(null);
      playBtn.innerHTML = cfg.ICONS.play + "<span>" + t("playNow") + "</span>";

      api.fetchEpisodicDetail(item.kind, item.id).then(function (detail) {
        if (!uiState.detailItem || uiState.detailItem.id !== item.id) return;
        uiState.detailSeriesData = detail;
        renderCreditsList(creditsEl, null, item, detail);
        if (detail.genres && detail.genres.length && badges) {
          badges.innerHTML = detail.genres.map(function (g) {
            return '<span class="badge-pill is-muted">' + (cfg.GENRE_LABELS[g] || g) + "</span>";
          }).join("");
        }
        var lastHist = store.getLastEpisodeForSeries(detail.id, item.kind);
        var defaultSeason = (lastHist && lastHist.season) || (detail.seasons[0] && detail.seasons[0].season) || 1;
        renderModalSeasons(detail, defaultSeason);

        var resumeEp = null;
        if (lastHist) {
          var sObj = detail.seasons.find(function (s) { return s.season === lastHist.season; });
          resumeEp = sObj && sObj.episodes.find(function (e) { return e.episode === lastHist.episode; });
        }
        if (!resumeEp && detail.seasons[0] && detail.seasons[0].episodes[0]) {
          resumeEp = detail.seasons[0].episodes[0];
        }
        if (resumeEp) {
          var epLaunch = resolveDetailServerLaunch(detail, resumeEp);
          renderDetailServerBar(detail, resumeEp, epLaunch.activeAutoId);
          var resolvedEpUrl = epLaunch.url;
          var canInlineSeries = !isApkRuntime() && !!resolvedEpUrl;
          if (canInlineSeries) {
            if (kicker) kicker.textContent = "T" + resumeEp.season + " · E" + resumeEp.episode + " · " + (resumeEp.name || formatTypeLabel(item));
            store.markEpisodeWatched(detail.id, resumeEp.season, resumeEp.episode);
            store.saveWatchProgress({
              id: detail.id,
              kind: detail.kind || item.kind || "tv",
              name: detail.name || item.name,
              img: detail.img || item.img,
              year: detail.year || item.year,
              embed: resumeEp.embed,
              season: resumeEp.season,
              episode: resumeEp.episode,
              episodeName: resumeEp.name || "",
              percent: 15
            });
            loadDetailInlineEmbed(resolvedEpUrl, {
              item: detail,
              epObj: resumeEp,
              serverQueue: epLaunch.serverQueue
            });
            playBtn.innerHTML = cfg.ICONS.fullscreen + "<span>Modo Cine</span>";
          } else {
            playBtn.innerHTML = cfg.ICONS.play + "<span>" + (lastHist ? ("Continuar T" + resumeEp.season + " E" + resumeEp.episode) : ("Reproducir T" + resumeEp.season + " E" + resumeEp.episode)) + "</span>";
          }
          playBtn.onclick = function () {
            closeDetailModal();
            eng.openEpisode(detail, resumeEp);
          };
        }
      }).catch(function () {
        episodesGrid.innerHTML = '<div style="color:var(--danger);">No se pudieron cargar los episodios de esta serie.</div>';
      });
    } else {
      seasonsWrap.classList.add("hidden");
      renderSimilarTitles(item);
      var movieLaunch = resolveDetailServerLaunch(item, null);
      renderDetailServerBar(item, null, movieLaunch.activeAutoId);
      var resolvedMovieUrl = movieLaunch.url;
      if (!isApkRuntime() && resolvedMovieUrl) {
        loadDetailInlineEmbed(resolvedMovieUrl, {
          item: item,
          epObj: null,
          serverQueue: movieLaunch.serverQueue
        });
        store.saveWatchProgress({
          id: item.id,
          kind: "movie",
          name: item.name,
          img: item.img,
          year: item.year,
          embed: item.embed,
          percent: 15
        });
        playBtn.innerHTML = cfg.ICONS.fullscreen + "<span>Modo Cine</span>";
      } else {
        playBtn.innerHTML = cfg.ICONS.play + "<span>" + t("playNow") + "</span>";
      }
      playBtn.onclick = function () {
        closeDetailModal();
        eng.openMovie(item);
      };
    }

    setTimeout(function () {
      if (modal.classList.contains("is-open") && global.OpenPlayerNav) {
        global.OpenPlayerNav.setFocus(playBtn);
      }
    }, 80);
  }

  /* --- Parental PIN Modal (4 Digits, TV D-Pad Friendly) ------------------ */
  function openPinModal(opts) {
    opts = opts || {};
    var modal = document.getElementById("modal-pin");
    var titleEl = document.getElementById("pin-modal-title");
    var subEl = document.getElementById("pin-modal-sub");
    var dotsEl = document.getElementById("pin-dots");
    var errEl = document.getElementById("pin-error-text");
    var padEl = document.getElementById("pin-keypad");
    if (!modal || !dotsEl || !padEl) return;

    if (global.OpenPlayerNav && global.OpenPlayerNav.rememberOpener) {
      global.OpenPlayerNav.rememberOpener();
    }
    var entered = "";
    if (titleEl) titleEl.textContent = opts.title || "PIN Parental (4 dígitos)";
    if (subEl) subEl.textContent = opts.sub || "Ingresa 4 dígitos con el control remoto o teclado.";
    if (errEl) errEl.textContent = "";

    function paintDots() {
      var nodes = dotsEl.querySelectorAll(".pin-dot");
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].classList.toggle("is-filled", i < entered.length);
      }
    }
    paintDots();

    function closePin() {
      modal.classList.remove("is-open");
      if (global.OpenPlayerNav && global.OpenPlayerNav.restoreOpenerFocus) {
        global.OpenPlayerNav.restoreOpenerFocus();
      }
    }

    function pushDigit(d) {
      if (entered.length >= 4) return;
      entered += String(d);
      if (errEl) errEl.textContent = "";
      paintDots();
      if (entered.length === 4) {
        if (opts.expectedPin && entered !== opts.expectedPin) {
          if (errEl) errEl.textContent = "PIN incorrecto. Intenta de nuevo.";
          entered = "";
          setTimeout(paintDots, 180);
          return;
        }
        var finalPin = entered;
        modal.classList.remove("is-open");
        if (typeof opts.onSuccess === "function") opts.onSuccess(finalPin);
      }
    }

    padEl.innerHTML = "";
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Borrar", "0", "Cerrar"].forEach(function (lbl) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pin-key focusable " + ((lbl === "Borrar" || lbl === "Cerrar") ? "is-fn" : "");
      btn.textContent = lbl;
      btn.onclick = function () {
        if (lbl === "Borrar") {
          entered = entered.slice(0, -1);
          paintDots();
        } else if (lbl === "Cerrar") {
          closePin();
        } else {
          pushDigit(lbl);
        }
      };
      padEl.appendChild(btn);
    });

    modal.classList.add("is-open");
    var firstKey = padEl.querySelector(".pin-key");
    if (firstKey && global.OpenPlayerNav) {
      setTimeout(function () {
        if (modal.classList.contains("is-open") && global.OpenPlayerNav) {
          global.OpenPlayerNav.setFocus(firstKey);
        }
      }, 80);
    }
  }

  function requireParentalPinIfNeeded(onPass) {
    var pin = (store.getSettings().parentalPin || "").trim();
    if (!pin || !isKidsProfileActive()) {
      onPass();
      return;
    }
    openPinModal({
      title: "Desbloquear Control Parental",
      sub: "Ingresa el PIN de 4 dígitos para salir del Modo Niños.",
      expectedPin: pin,
      onSuccess: onPass
    });
  }

  /* --- Family Profiles Switcher & Voice Search --------------------------- */
  function openProfilesModal() {
    var modal = document.getElementById("modal-profiles");
    var grid = document.getElementById("profiles-grid");
    if (!modal || !grid) return;
    if (global.OpenPlayerNav && global.OpenPlayerNav.rememberOpener) {
      global.OpenPlayerNav.rememberOpener();
    }
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }

    var profiles = store.getProfiles();
    var activeId = store.getActiveProfileId();
    grid.innerHTML = "";

    profiles.forEach(function (prof) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "profile-card focusable " + (prof.id === activeId ? "is-active" : "");
      var initial = (prof.name || "P").charAt(0).toUpperCase();
      card.innerHTML =
        '<div class="profile-avatar" style="background:' + (prof.color || "#0072d2") + ';">' + initial + "</div>" +
        '<div style="font-weight:800;font-size:14px;">' + prof.name + "</div>" +
        '<div style="font-size:11px;color:var(--muted);">' + (prof.isKids ? "Modo Niños" : "Perfil General") + "</div>";
      card.onclick = function () {
        function applyProfileSwitch() {
          store.setActiveProfile(prof.id);
          updateTopbarProfileUI();
          modal.classList.remove("is-open");
          showToast("Perfil activo: " + prof.name, "success");
          uiState.homeAutoStarted = false;
          navigateTo(uiState.activeView);
        }
        if (isKidsProfileActive() && !prof.isKids && (store.getSettings().parentalPin || "").trim()) {
          modal.classList.remove("is-open");
          requireParentalPinIfNeeded(applyProfileSwitch);
          return;
        }
        applyProfileSwitch();
      };
      grid.appendChild(card);
    });

    modal.classList.add("is-open");
    var first = grid.querySelector(".profile-card");
    if (first && global.OpenPlayerNav) {
      setTimeout(function () {
        if (modal.classList.contains("is-open") && global.OpenPlayerNav) {
          global.OpenPlayerNav.setFocus(first);
        }
      }, 80);
    }
  }

  function applyVoiceQuery(text) {
    var clean = String(text || "").trim();
    if (!clean) return;
    uiState.searchQuery = clean;
    var topWrap = document.getElementById("topbar-search-wrap");
    var topIn = document.getElementById("topbar-search-input");
    var globalIn = document.getElementById("global-search-input");
    if (topWrap) topWrap.classList.add("is-open");
    if (topIn) topIn.value = clean;
    if (globalIn) globalIn.value = clean;
    api.boostMoviesSync();
    triggerRemoteChannelSearch(clean);
    navigateTo("search");
    showToast("Búsqueda por voz: " + clean, "info");
  }

  global.OpenPlayerOnVoiceResult = applyVoiceQuery;

  function startVoiceSearch() {
    if (global.OpenPlayerAndroid && typeof global.OpenPlayerAndroid.startVoiceSearch === "function") {
      global.OpenPlayerAndroid.startVoiceSearch();
      return;
    }
    var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SR) {
      showToast("Usa el micrófono en la app Android TV / Google TV o escribe aquí", "info");
      var topWrap = document.getElementById("topbar-search-wrap");
      var topIn = document.getElementById("topbar-search-input");
      if (topWrap && topIn) {
        topWrap.classList.add("is-open");
        topIn.focus();
      }
      return;
    }
    try {
      var rec = new SR();
      rec.lang = "es-ES";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      showToast("Escuchando... habla ahora", "info");
      rec.onresult = function (ev) {
        var transcript = ev && ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
        if (transcript) applyVoiceQuery(transcript);
      };
      rec.onerror = function () {
        showToast("No se pudo reconocer audio", "error");
      };
      rec.start();
    } catch (_) {
      showToast("No se pudo iniciar el micrófono", "error");
    }
  }

  function renderModalSeasons(detail, seasonNum) {
    uiState.detailSeason = seasonNum;
    var tabs = document.getElementById("detail-season-tabs");
    var grid = document.getElementById("detail-episodes-grid");
    if (!tabs || !grid) return;

    tabs.innerHTML = "";
    detail.seasons.forEach(function (s) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip-btn focusable " + (s.season === seasonNum ? "is-active" : "");
      btn.textContent = "Temporada " + s.season + " (" + s.episodes.length + ")";
      btn.onclick = function () { renderModalSeasons(detail, s.season); };
      tabs.appendChild(btn);
    });

    var activeSeason = detail.seasons.find(function (s) { return s.season === seasonNum; }) || detail.seasons[0];
    grid.innerHTML = "";
    if (!activeSeason || !activeSeason.episodes.length) {
      grid.innerHTML = '<div style="color:var(--muted);">Sin episodios disponibles.</div>';
      return;
    }

    activeSeason.episodes.forEach(function (ep, idx) {
      var watched = store.isEpisodeWatched(detail.id, ep.season, ep.episode);
      var card = document.createElement("button");
      card.type = "button";
      card.className = "nf-episode-row focusable";
      card.innerHTML =
        '<span class="nf-ep-idx">' + (ep.episode || (idx + 1)) + "</span>" +
        '<div class="nf-ep-thumb"><img alt=""><span class="nf-ep-play-badge">' + cfg.ICONS.play + "</span></div>" +
        '<div class="nf-ep-meta">' +
        '<div class="nf-ep-title"></div>' +
        '<div class="nf-ep-sub">Temporada ' + ep.season + " · Episodio " + ep.episode + (watched ? '<span class="ep-watched-badge">Visto</span>' : "") + "</div>" +
        "</div>";
      card.querySelector(".nf-ep-title").textContent = ep.name || ("Episodio " + (ep.episode || (idx + 1)));
      api.attachImageWithFallback(card.querySelector("img"), { name: ep.name, img: ep.img || detail.img, kind: "tv" });
      card.onclick = function () {
        if (!isApkRuntime() && ep.embed) {
          store.markEpisodeWatched(detail.id, ep.season, ep.episode);
          store.saveWatchProgress({
            id: detail.id,
            kind: detail.kind || "tv",
            name: detail.name,
            img: detail.img,
            year: detail.year,
            embed: ep.embed,
            season: ep.season,
            episode: ep.episode,
            episodeName: ep.name || "",
            percent: 15
          });
          var kicker = document.getElementById("detail-type-kicker");
          if (kicker) kicker.textContent = "T" + ep.season + " · E" + ep.episode + " · " + (ep.name || "");
          var playBtn = document.getElementById("detail-play-btn");
          if (playBtn) {
            playBtn.innerHTML = cfg.ICONS.fullscreen + "<span>Modo Cine</span>";
            playBtn.onclick = function () {
              closeDetailModal();
              eng.openEpisode(detail, ep);
            };
          }
          var epLaunch2 = resolveDetailServerLaunch(detail, ep);
          renderDetailServerBar(detail, ep, epLaunch2.activeAutoId);
          loadDetailInlineEmbed(epLaunch2.url, {
            item: detail,
            epObj: ep,
            serverQueue: epLaunch2.serverQueue
          });
          renderModalSeasons(detail, ep.season);
          var modalEl = document.getElementById("modal-detail");
          var box = modalEl && modalEl.querySelector(".nf-detail-box");
          if (box) box.scrollTop = 0;
          return;
        }
        clearDetailInlineEmbed();
        document.getElementById("modal-detail").classList.remove("is-open");
        eng.openEpisode(detail, ep);
      };
      grid.appendChild(card);
    });
  }

  /* --- M3U Addons Manager & Virtual Keyboard ----------------------------- */
  function openAddonsModal() {
    var modal = document.getElementById("modal-addons");
    if (!modal) return;
    renderAddonsList();
    modal.classList.add("is-open");
  }

  function renderAddonsList() {
    var host = document.getElementById("addons-installed-list");
    if (!host) return;
    var lists = store.getM3ULists();
    if (!lists.length) {
      host.innerHTML = '<div style="color:var(--muted);font-size:13px;">No hay listas M3U agregadas todavía.</div>';
      return;
    }
    host.innerHTML = "";
    lists.forEach(function (l) {
      var row = document.createElement("div");
      row.className = "channel-row";
      row.style.gridTemplateColumns = "1fr auto auto";
      row.innerHTML =
        '<div class="channel-meta"><div class="channel-name">' + (l.name || "Lista M3U") + '</div><div class="channel-cat-label">' + (l.channels ? l.channels.length : 0) + " canales · " + (l.url || "Archivo local") + "</div></div>" +
        '<button type="button" class="chip-btn focusable ' + (l.enabled !== false ? "is-active" : "") + '" data-toggle-m3u="' + l.id + '">' + (l.enabled !== false ? "Activa" : "Inactiva") + "</button>" +
        '<button type="button" class="chip-btn focusable" data-del-m3u="' + l.id + '">' + cfg.ICONS.trash + "</button>";
      host.appendChild(row);
    });

    host.querySelectorAll("[data-toggle-m3u]").forEach(function (btn) {
      btn.onclick = function () {
        var listsNext = store.getM3ULists().map(function (x) {
          if (x.id === btn.dataset.toggleM3u) x.enabled = x.enabled === false;
          return x;
        });
        store.saveM3ULists(listsNext);
        api.refreshM3UChannels().then(function () {
          renderAddonsList();
          if (uiState.activeView === "live") renderLiveView();
        });
      };
    });
    host.querySelectorAll("[data-del-m3u]").forEach(function (btn) {
      btn.onclick = function () {
        var listsNext = store.getM3ULists().filter(function (x) { return x.id !== btn.dataset.delM3u; });
        store.saveM3ULists(listsNext);
        api.refreshM3UChannels().then(function () {
          renderAddonsList();
          if (uiState.activeView === "live") renderLiveView();
        });
      };
    });
  }

  function openVirtualKeyboard(initialValue, onConfirm) {
    var modal = document.getElementById("modal-vkb");
    var input = document.getElementById("vkb-input");
    var grid = document.getElementById("vkb-grid");
    if (!modal || !input || !grid) return;

    uiState.vkbCallback = onConfirm;
    input.value = initialValue || "";

    var rows = [
      "1","2","3","4","5","6","7","8","9","0",
      "q","w","e","r","t","y","u","i","o","p",
      "a","s","d","f","g","h","j","k","l","-",
      "z","x","c","v","b","n","m",".","/","_",
      ":","?","=","&","https://",".m3u8",".m3u"," ","BORRAR","LISTO"
    ];

    grid.innerHTML = "";
    rows.forEach(function (key) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vkb-key focusable" + (key.length > 2 ? " is-wide" : "");
      btn.textContent = key === " " ? "ESPACIO" : key;
      btn.onclick = function () {
        if (key === "BORRAR") input.value = input.value.slice(0, -1);
        else if (key === "LISTO") {
          modal.classList.remove("is-open");
          if (typeof uiState.vkbCallback === "function") uiState.vkbCallback(input.value);
        } else {
          input.value += key;
        }
      };
      grid.appendChild(btn);
    });

    modal.classList.add("is-open");
    var firstKey = grid.querySelector(".vkb-key");
    if (firstKey && global.OpenPlayerNav) global.OpenPlayerNav.setFocus(firstKey);
  }

  function applyLowPowerMode() {
    var s = store.getSettings();
    if (document.body) {
      document.body.classList.toggle("low-power-mode", !!s.lowPowerMode);
    }
  }

  /* --- Settings & API Diagnostics ---------------------------------------- */
  function renderSettingsView() {
    var s = store.getSettings();
    var apiInput = document.getElementById("set-api-base");
    var proxyInput = document.getElementById("set-cors-proxy");
    var langSelect = document.getElementById("set-ui-lang");
    var prefer1080Btn = document.getElementById("set-prefer-1080p");
    var subSwitch = document.getElementById("set-sub-enabled");
    var autoNextSwitch = document.getElementById("set-auto-next");
    var lowPowerBtn = document.getElementById("set-low-power");
    var hideDeadBtn = document.getElementById("set-hide-dead");
    var tmdbInput = document.getElementById("set-tmdb-key");
    var updateUrlInput = document.getElementById("set-update-url");

    if (apiInput) apiInput.value = s.apiBase;
    if (proxyInput) proxyInput.value = s.corsProxy;
    if (langSelect) langSelect.value = s.uiLang;
    if (tmdbInput) tmdbInput.value = s.tmdbApiKey || "";
    if (updateUrlInput) updateUrlInput.value = s.updateFeedUrl || "";
    if (prefer1080Btn) {
      prefer1080Btn.textContent = (s.prefer1080p !== false) ? "Estándar mínimo 1080p Full HD: ON" : "Estándar mínimo 1080p Full HD: OFF";
      prefer1080Btn.classList.toggle("is-active", s.prefer1080p !== false);
    }
    if (subSwitch) {
      subSwitch.textContent = s.subtitlesEnabled ? t("subtitlesOn") : t("subtitlesOff");
      subSwitch.classList.toggle("is-active", !!s.subtitlesEnabled);
    }
    if (autoNextSwitch) {
      autoNextSwitch.textContent = s.autoNextEpisode ? "Siguiente Episodio Automático: ON" : "Siguiente Episodio Automático: OFF";
      autoNextSwitch.classList.toggle("is-active", !!s.autoNextEpisode);
    }
    if (lowPowerBtn) {
      lowPowerBtn.textContent = s.lowPowerMode ? "Modo Ligero (Win7 / TV): ON" : "Modo Ligero (Win7 / TV): OFF";
      lowPowerBtn.classList.toggle("is-active", !!s.lowPowerMode);
    }
    if (hideDeadBtn) {
      hideDeadBtn.textContent = s.hideDeadChannels ? "Ocultar canales caídos: ON" : "Ocultar canales caídos: OFF";
      hideDeadBtn.classList.toggle("is-active", !!s.hideDeadChannels);
    }
    var pinBtn = document.getElementById("set-pin-btn");
    if (pinBtn) {
      var hasPin = !!(s.parentalPin && s.parentalPin.length === 4);
      pinBtn.textContent = hasPin ? "PIN Parental: ON (4 dígitos)" : "PIN Parental: OFF";
      pinBtn.classList.toggle("is-active", hasPin);
    }

    var lanHost = document.getElementById("set-lan-urls");
    if (lanHost) {
      api.detectLocalServer().then(function (info) {
        if (info && info.standalone) {
          lanHost.innerHTML =
            '<div class="lan-url-pill">App Android TV / Google TV autónoma activa</div>' +
            '<div style="font-size:12px;color:var(--muted);margin-top:4px;">Funciona 100% independiente en este televisor con proxy HLS integrado. No requiere ninguna PC encendida.</div>';
        } else if (info && info.urls && info.urls.length) {
          lanHost.innerHTML = info.urls.map(function (u) { return '<div class="lan-url-pill">' + u + "</div>"; }).join("") +
            '<div style="font-size:12px;color:var(--muted);margin-top:4px;">En Google TV / Android TV abre esta dirección desde TV Bro, BrowseHere o Downloader y navega con el control remoto (D-Pad / OK / Atrás).</div>';
        } else {
          lanHost.innerHTML = '<div class="lan-url-pill">Modo autónomo activo · Inicia Iniciar_OpenPlayer_SmartTV.bat en tu PC para transmitir a Google TV por Wi-Fi</div>';
        }
      });
    }
    renderVodSourcesList();
    refreshImageCacheStatus();
  }

  function refreshImageCacheStatus() {
    var statusEl = document.getElementById("set-img-cache-status");
    if (!statusEl) return;
    if (global.__OPENPLAYER_APK__ || api.hasLocalProxy()) {
      fetch("/api/cache-stats", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (info) {
          if (info && info.ok) {
            var mb = ((Number(info.bytes || 0)) / (1024 * 1024)).toFixed(1);
            statusEl.textContent = "Caché offline TV activo: " + info.files + " carátulas guardadas (" + mb + " MB / 50.0 MB)";
          }
        })
        .catch(function () {});
    } else if (global.caches && typeof global.caches.open === "function") {
      global.caches.open("bora-posters-v1")
        .then(function (cache) { return cache.keys(); })
        .then(function (keys) {
          statusEl.textContent = "Caché Service Worker activo: " + keys.length + " carátulas guardadas offline (límite ~50 MB / 1.800 pósters)";
        })
        .catch(function () {});
    }
  }

  function renderVodSourcesList() {
    var host = document.getElementById("vod-src-list");
    if (!host) return;
    var sources = store.getVodSources();
    if (!sources.length) {
      host.innerHTML = '<div style="color:var(--muted);font-size:12.5px;">Sin fuentes VOD externas configuradas.</div>';
      return;
    }
    host.innerHTML = "";
    sources.forEach(function (src) {
      var row = document.createElement("div");
      row.className = "channel-row";
      row.style.gridTemplateColumns = "1fr auto auto";
      row.innerHTML =
        '<div class="channel-meta"><div class="channel-name">' + (src.name || "Fuente JSON") + '</div><div class="channel-cat-label">' + src.url + "</div></div>" +
        '<button type="button" class="chip-btn focusable ' + (src.enabled !== false ? "is-active" : "") + '" data-toggle-vod="' + src.id + '">' + (src.enabled !== false ? "Activa" : "Inactiva") + "</button>" +
        '<button type="button" class="chip-btn focusable" data-del-vod="' + src.id + '">' + cfg.ICONS.trash + "</button>";
      host.appendChild(row);
    });
    host.querySelectorAll("[data-toggle-vod]").forEach(function (btn) {
      btn.onclick = function () {
        var next = store.getVodSources().map(function (s) {
          if (s.id === btn.dataset.toggleVod) s.enabled = s.enabled === false;
          return s;
        });
        store.saveVodSources(next);
        renderVodSourcesList();
        api.refreshAllVodSources();
      };
    });
    host.querySelectorAll("[data-del-vod]").forEach(function (btn) {
      btn.onclick = function () {
        var next = store.getVodSources().filter(function (s) { return s.id !== btn.dataset.delVod; });
        store.saveVodSources(next);
        renderVodSourcesList();
      };
    });
  }

  function runApiDiagnostics() {
    var out = document.getElementById("diag-output");
    if (!out) return;
    out.textContent = "Probando endpoints de openplayer.sbs...";
    var endpoints = [
      "/api/movies?page=1&limit=2",
      "/api/tv?page=1&limit=2",
      "/api/tv/39351",
      "/api/animes?page=1&limit=2",
      "/api/novels?page=1&limit=2",
      "/api/channels?limit=5"
    ];
    Promise.all(endpoints.map(function (ep) {
      var t0 = performance.now();
      return api.fetchJson(ep, 8000).then(function (data) {
        return { endpoint: ep, status: "200 OK", ms: Math.round(performance.now() - t0), sample: data };
      }).catch(function (err) {
        return { endpoint: ep, status: "ERROR", ms: Math.round(performance.now() - t0), error: err.message };
      });
    })).then(function (results) {
      out.textContent = JSON.stringify(results, null, 2);
    });
  }

  /* --- Navigation Router ------------------------------------------------- */
  function navigateTo(viewId) {
    if (viewId === "settings" && !pinBypassOnce && isKidsProfileActive() && (store.getSettings().parentalPin || "").trim()) {
      requireParentalPinIfNeeded(function () {
        pinBypassOnce = true;
        navigateTo("settings");
      });
      return;
    }
    pinBypassOnce = false;
    if (uiState.activeView === "live" && viewId !== "live") {
      eng.stopMiniPlayer();
    }
    if (uiState.activeView === "home" && viewId !== "home") {
      eng.stopHomeLivePlayer();
    }
    uiState.activeView = viewId;

    document.querySelectorAll(".view-section").forEach(function (sec) {
      sec.classList.toggle("is-active", sec.id === "view-" + viewId);
    });
    document.querySelectorAll(".nav-item").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.dataset.nav === viewId);
    });

    var topTitle = document.getElementById("top-bar-title");
    if (topTitle) {
      var titleMap = {
        home: "Bora Streaming · TV en Vivo y Streaming",
        movies: t("moviesTitle"),
        series: t("seriesTitle"),
        anime: t("animeTitle"),
        novels: t("novelsTitle"),
        live: t("liveTitle"),
        search: t("navSearch"),
        mylist: t("myListTitle"),
        settings: t("settingsTitle")
      };
      topTitle.textContent = titleMap[viewId] || "Bora Streaming";
    }

    if (viewId === "home") {
      renderHomeMagisStage(false);
      renderHomeView();
    }
    if (viewId === "movies") { renderMoviesFilters(); loadMoviesByFilter(uiState.moviesPageItems.length === 0); }
    if (viewId === "series") { renderSeriesFilters(); renderSeriesGrid(true); }
    if (viewId === "anime") { api.boostAnimesSync(); renderAnimeFilters(); renderAnimeGrid(true); }
    if (viewId === "novels") { renderNovelsFilters(); renderNovelsGrid(true); }
    if (viewId === "live") renderLiveView();
    if (viewId === "search") renderSearchView();
    if (viewId === "mylist") renderMyListView();
    if (viewId === "settings") renderSettingsView();

    var viewport = document.getElementById("main-viewport");
    if (viewport) viewport.scrollTop = 0;

    var fromSidebar = !!(document.activeElement && document.activeElement.closest && document.activeElement.closest(".sidebar"));
    var tvActive = !!(document.body && document.body.classList.contains("tv-remote-active"));
    if (tvActive || fromSidebar) {
      setTimeout(function () {
        if (global.OpenPlayerNav && global.OpenPlayerNav.focusViewContent) {
          global.OpenPlayerNav.focusViewContent(viewId);
        }
      }, 45);
    }
  }

  function resumeActiveLiveView() {
    if (uiState.activeView === "home") renderHomeMagisStage(false);
    if (uiState.activeView === "live" && uiState.activeChannel) eng.loadMiniChannel(uiState.activeChannel, true);
  }

  function bindStaticUiControls() {
    document.querySelectorAll("[data-nav]").forEach(function (btn) {
      btn.onclick = function () { navigateTo(btn.dataset.nav); };
    });
    document.querySelectorAll("[data-hub-target]").forEach(function (hub) {
      hub.onclick = function () {
        var target = hub.dataset.hubTarget;
        if (target === "popular") { uiState.moviesFilter = "popular"; navigateTo("movies"); }
        else if (target === "releases") { uiState.moviesFilter = "year_curr"; navigateTo("movies"); }
        else navigateTo(target);
      };
    });

    // Top Bar Netflix Expandable Search
    var topSearchWrap = document.getElementById("topbar-search-wrap");
    var topSearchToggle = document.getElementById("topbar-search-toggle");
    var topSearchInput = document.getElementById("topbar-search-input");
    var searchInput = document.getElementById("global-search-input");

    if (topSearchToggle && topSearchWrap && topSearchInput) {
      topSearchToggle.onclick = function () {
        var willOpen = !topSearchWrap.classList.contains("is-open");
        topSearchWrap.classList.toggle("is-open", willOpen);
        if (willOpen) {
          topSearchInput.focus();
        } else if (!topSearchInput.value.trim()) {
          topSearchInput.blur();
        } else {
          navigateTo("search");
        }
      };
      topSearchInput.oninput = function () {
        uiState.searchQuery = topSearchInput.value;
        if (searchInput) searchInput.value = topSearchInput.value;
        api.boostMoviesSync();
        triggerRemoteChannelSearch(uiState.searchQuery);
        if (uiState.activeView !== "search" && uiState.searchQuery.trim().length > 0) {
          navigateTo("search");
        } else if (uiState.activeView === "search") {
          renderSearchView();
        }
      };
      topSearchInput.onkeydown = function (ev) {
        if (ev.key === "Enter") {
          ev.preventDefault();
          navigateTo("search");
        } else if (ev.key === "Escape") {
          topSearchWrap.classList.remove("is-open");
          topSearchInput.blur();
        }
      };
    }

    // Home Magis stage controls
    var homePrev = document.getElementById("home-live-chprev");
    var homeNext = document.getElementById("home-live-chnext");
    var homeReload = document.getElementById("home-live-reload");
    var homeFull = document.getElementById("home-live-fullscreen");
    var homeCatToggle = document.getElementById("home-cat-toggle-btn");
    var homeHideDead = document.getElementById("home-hide-dead-btn");
    var homeVolSlider = document.getElementById("home-live-volume");
    if (homePrev) homePrev.onclick = function () { selectHomeChannelByIndex(uiState.homeChannelIdx - 1, true); };
    if (homeNext) homeNext.onclick = function () { selectHomeChannelByIndex(uiState.homeChannelIdx + 1, true); };
    if (homeReload) homeReload.onclick = function () { selectHomeChannelByIndex(uiState.homeChannelIdx, true); };
    if (homeFull) {
      homeFull.onclick = function () {
        var ch = uiState.homeChannels[uiState.homeChannelIdx];
        if (ch) eng.openChannelFullscreen(ch, uiState.homeChannels, uiState.homeChannelIdx);
      };
    }
    if (homeCatToggle) {
      homeCatToggle.onclick = function () {
        uiState.homeCatMenuOpen = !uiState.homeCatMenuOpen;
        var gridEl = document.getElementById("home-cat-grid");
        if (gridEl) gridEl.classList.toggle("hidden", !uiState.homeCatMenuOpen);
        homeCatToggle.classList.toggle("is-active", !!uiState.homeCatMenuOpen);
      };
    }
    if (homeHideDead) {
      homeHideDead.onclick = function () {
        var cur = !!store.getSettings().hideDeadChannels;
        store.updateSettings({ hideDeadChannels: !cur });
        renderHomeMagisStage(false);
        showToast(!cur ? "Ocultando canales sin señal" : "Mostrando todos los canales", "info");
      };
    }
    if (homeVolSlider) {
      homeVolSlider.oninput = function () { eng.setHomeVolume(homeVolSlider.value); };
    }

    var voiceBtn = document.getElementById("topbar-voice-btn");
    if (voiceBtn) voiceBtn.onclick = startVoiceSearch;
    var profileBtn = document.getElementById("topbar-profile-btn");
    if (profileBtn) profileBtn.onclick = openProfilesModal;

    var catClose = document.getElementById("categories-close-btn");
    if (catClose) catClose.onclick = function () { document.getElementById("modal-categories").classList.remove("is-open"); };

    var profClose = document.getElementById("profiles-close-btn");
    if (profClose) profClose.onclick = function () { document.getElementById("modal-profiles").classList.remove("is-open"); };
    var profKidsToggle = document.getElementById("profile-new-kids");
    if (profKidsToggle) {
      profKidsToggle.onclick = function () {
        var isK = profKidsToggle.dataset.kids === "1";
        profKidsToggle.dataset.kids = isK ? "0" : "1";
        profKidsToggle.textContent = isK ? "Modo Niños: OFF" : "Modo Niños: ON";
        profKidsToggle.classList.toggle("is-active", !isK);
      };
    }
    var profAddBtn = document.getElementById("profile-add-btn");
    if (profAddBtn) {
      profAddBtn.onclick = function () {
        var nameIn = document.getElementById("profile-new-name");
        var val = nameIn ? nameIn.value.trim() : "";
        if (!val) { showToast("Escribe un nombre para el perfil", "error"); return; }
        var isK = profKidsToggle && profKidsToggle.dataset.kids === "1";
        store.addProfile(val, isK, isK ? "#d97706" : "#0284c7");
        if (nameIn) nameIn.value = "";
        openProfilesModal();
        showToast("Perfil creado: " + val, "success");
      };
    }

    var heroPrev = document.getElementById("hero-prev-btn");
    var heroNext = document.getElementById("hero-next-btn");
    var heroBox = document.getElementById("hero-banner-box");
    if (heroPrev) heroPrev.onclick = function () { renderHeroSlide(uiState.heroIdx - 1); };
    if (heroNext) heroNext.onclick = function () { renderHeroSlide(uiState.heroIdx + 1); };
    if (heroBox) {
      heroBox.onmouseenter = function () { uiState.heroPaused = true; };
      heroBox.onmouseleave = function () { uiState.heroPaused = false; };
    }

    var fastAll = document.getElementById("home-fast-all-channels");
    var fastPrevCh = document.getElementById("home-fast-prevch");
    var fastSurprise = document.getElementById("home-fast-surprise");
    var fastM3u = document.getElementById("home-fast-m3u");
    var fastVod = document.getElementById("home-fast-vod");
    if (fastAll) fastAll.onclick = function () { navigateTo("live"); };
    if (fastPrevCh) fastPrevCh.onclick = function () { eng.jumpToPreviousChannel(); };
    if (fastSurprise) fastSurprise.onclick = openSurprisePick;
    if (fastM3u) fastM3u.onclick = openAddonsModal;
    if (fastVod) {
      fastVod.onclick = function () {
        var rails = document.getElementById("home-rails");
        if (rails) {
          try {
            rails.scrollIntoView({ behavior: isLowPowerMode() ? "auto" : "smooth" });
          } catch (_) {
            try { rails.scrollIntoView(true); } catch (__) {}
          }
        }
      };
    }

    var moviesYear = document.getElementById("movies-year-select");
    if (moviesYear) {
      moviesYear.onchange = function () {
        uiState.moviesYear = moviesYear.value;
        loadMoviesByFilter(true);
      };
    }
    var moviesSort = document.getElementById("movies-sort-select");
    if (moviesSort) moviesSort.onchange = function () { uiState.moviesSort = moviesSort.value; renderMoviesGrid(true); };
    var seriesSort = document.getElementById("series-sort-select");
    if (seriesSort) seriesSort.onchange = function () { uiState.seriesSort = seriesSort.value; renderSeriesGrid(true); };
    var animeSort = document.getElementById("anime-sort-select");
    if (animeSort) animeSort.onchange = function () { uiState.animeSort = animeSort.value; renderAnimeGrid(true); };
    var novelsSort = document.getElementById("novels-sort-select");
    if (novelsSort) novelsSort.onchange = function () { uiState.novelsSort = novelsSort.value; renderNovelsGrid(true); };

    var liveSearch = document.getElementById("live-search-input");
    if (liveSearch) liveSearch.oninput = function () { uiState.liveSearch = liveSearch.value; uiState.liveRenderLimit = 80; renderLiveView(); };
    var liveAddBtn = document.getElementById("live-add-m3u-btn");
    if (liveAddBtn) liveAddBtn.onclick = openAddonsModal;

    var searchClear = document.getElementById("search-clear-btn");
    if (searchInput) {
      searchInput.oninput = function () {
        uiState.searchQuery = searchInput.value;
        if (topSearchInput) topSearchInput.value = searchInput.value;
        api.boostMoviesSync();
        triggerRemoteChannelSearch(uiState.searchQuery);
        renderSearchView();
      };
    }
    if (searchClear) {
      searchClear.onclick = function () {
        uiState.searchQuery = "";
        uiState.searchRemoteChannels = [];
        if (searchInput) { searchInput.value = ""; searchInput.focus(); }
        if (topSearchInput) topSearchInput.value = "";
        renderSearchView();
      };
    }
    var searchVkbBtn = document.getElementById("search-vkb-btn");
    if (searchVkbBtn) {
      searchVkbBtn.onclick = function () {
        openVirtualKeyboard(uiState.searchQuery, function (val) {
          uiState.searchQuery = val;
          if (searchInput) searchInput.value = val;
          api.boostMoviesSync();
          triggerRemoteChannelSearch(val);
          renderSearchView();
        });
      };
    }
    document.querySelectorAll("[data-search-tab]").forEach(function (tabBtn) {
      tabBtn.onclick = function () {
        uiState.searchTab = tabBtn.dataset.searchTab;
        document.querySelectorAll("[data-search-tab]").forEach(function (b) { b.classList.toggle("is-active", b === tabBtn); });
        renderSearchView();
      };
    });

    var closeDetail = document.getElementById("detail-close-btn");
    if (closeDetail) {
      closeDetail.innerHTML = cfg.ICONS.close;
      closeDetail.onclick = closeDetailModal;
    }

    var detailOverlay = document.getElementById("modal-detail");
    if (detailOverlay) {
      detailOverlay.addEventListener("click", function (ev) {
        if (ev.target === detailOverlay) closeDetailModal();
      });
    }

    var detailSubsBtn = document.getElementById("detail-subs-btn");
    if (detailSubsBtn) {
      detailSubsBtn.textContent = "CC: " + (store.getSettings().subtitlesEnabled ? "ON" : "OFF");
      detailSubsBtn.onclick = function () {
        var s = store.getSettings();
        var nextVal = !s.subtitlesEnabled;
        store.updateSettings({ subtitlesEnabled: nextVal });
        detailSubsBtn.textContent = "CC: " + (nextVal ? "ON" : "OFF");
        showToast(nextVal ? t("subtitlesOn") : t("subtitlesOff"), "info");
      };
    }

    var addonsClose = document.getElementById("addons-close-btn");
    if (addonsClose) addonsClose.onclick = function () { document.getElementById("modal-addons").classList.remove("is-open"); };
    var addonsVkb = document.getElementById("addons-vkb-btn");
    if (addonsVkb) {
      addonsVkb.onclick = function () {
        var urlIn = document.getElementById("addons-url-input");
        openVirtualKeyboard(urlIn ? urlIn.value : "", function (val) { if (urlIn) urlIn.value = val; });
      };
    }
    var addonsAddBtn = document.getElementById("addons-add-btn");
    if (addonsAddBtn) {
      addonsAddBtn.onclick = function () {
        var nameIn = document.getElementById("addons-name-input");
        var urlIn = document.getElementById("addons-url-input");
        var url = urlIn ? urlIn.value.trim() : "";
        var name = (nameIn && nameIn.value.trim()) || "Lista IPTV";
        if (!/^https?:\/\//i.test(url)) {
          showToast("Ingresa una URL http:// o https:// válida", "error");
          return;
        }
        api.fetchM3UFromUrl(url, name).then(function (channels) {
          if (!channels.length) throw new Error("Sin canales válidos");
          var lists = store.getM3ULists();
          lists.push({ id: "m3u-" + Date.now(), name: name, url: url, enabled: true, channels: channels });
          store.saveM3ULists(lists);
          if (urlIn) urlIn.value = "";
          if (nameIn) nameIn.value = "";
          api.refreshM3UChannels().then(function () {
            renderAddonsList();
            if (uiState.activeView === "live") renderLiveView();
          });
          showToast("Lista agregada (" + channels.length + " canales)", "success");
        }).catch(function (err) {
          showToast("No se pudo cargar la lista: " + err.message, "error");
        });
      };
    }
    var addonsFile = document.getElementById("addons-file-input");
    if (addonsFile) {
      addonsFile.onchange = function () {
        var file = addonsFile.files && addonsFile.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var channels = api.parseM3U(String(reader.result || ""), file.name);
          if (!channels.length) { showToast("El archivo no contiene canales M3U válidos", "error"); return; }
          var lists = store.getM3ULists();
          lists.push({ id: "m3u-" + Date.now(), name: file.name, url: "", enabled: true, channels: channels });
          store.saveM3ULists(lists);
          api.refreshM3UChannels().then(function () {
            renderAddonsList();
            if (uiState.activeView === "live") renderLiveView();
          });
          showToast("Archivo cargado (" + channels.length + " canales)", "success");
        };
        reader.readAsText(file, "utf-8");
      };
    }

    var vkbClose = document.getElementById("vkb-close-btn");
    if (vkbClose) vkbClose.onclick = function () { document.getElementById("modal-vkb").classList.remove("is-open"); };
    var pinClose = document.getElementById("pin-close-btn");
    if (pinClose) pinClose.onclick = function () { document.getElementById("modal-pin").classList.remove("is-open"); };
    var installBtn = document.getElementById("topbar-install-btn");
    if (installBtn) {
      installBtn.onclick = function () {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        if (deferredInstallPrompt.userChoice) {
          deferredInstallPrompt.userChoice.then(function () {
            deferredInstallPrompt = null;
            installBtn.classList.add("hidden");
          });
        }
      };
    }

    var saveApiBtn = document.getElementById("set-save-api-btn");
    if (saveApiBtn) {
      saveApiBtn.onclick = function () {
        var apiBase = document.getElementById("set-api-base").value.trim() || cfg.DEFAULT_API_BASE;
        var corsProxy = document.getElementById("set-cors-proxy").value.trim();
        store.updateSettings({ apiBase: apiBase, corsProxy: corsProxy });
        showToast("Configuración guardada", "success");
      };
    }
    var langSel = document.getElementById("set-ui-lang");
    if (langSel) {
      langSel.onchange = function () {
        store.updateSettings({ uiLang: langSel.value });
        applyUiLanguage();
        navigateTo(uiState.activeView);
      };
    }
    var prefer1080Btn = document.getElementById("set-prefer-1080p");
    if (prefer1080Btn) {
      prefer1080Btn.onclick = function () {
        var cur = store.getSettings().prefer1080p !== false;
        store.updateSettings({ prefer1080p: !cur });
        renderSettingsView();
        showToast(!cur ? "Estándar mínimo 1080p Full HD activado" : "Calidad adaptativa libre", "success");
      };
    }
    var subBtn = document.getElementById("set-sub-enabled");
    if (subBtn) {
      subBtn.onclick = function () {
        var cur = store.getSettings().subtitlesEnabled;
        store.updateSettings({ subtitlesEnabled: !cur });
        eng.enforceSubtitleState();
        renderSettingsView();
      };
    }
    var autoNextBtn = document.getElementById("set-auto-next");
    if (autoNextBtn) {
      autoNextBtn.onclick = function () {
        var cur = store.getSettings().autoNextEpisode;
        store.updateSettings({ autoNextEpisode: !cur });
        renderSettingsView();
      };
    }
    var lowPowerBtn = document.getElementById("set-low-power");
    if (lowPowerBtn) {
      lowPowerBtn.onclick = function () {
        var cur = store.getSettings().lowPowerMode;
        store.updateSettings({ lowPowerMode: !cur });
        applyLowPowerMode();
        renderSettingsView();
      };
    }
    var hideDeadBtn = document.getElementById("set-hide-dead");
    if (hideDeadBtn) {
      hideDeadBtn.onclick = function () {
        var cur = !!store.getSettings().hideDeadChannels;
        store.updateSettings({ hideDeadChannels: !cur });
        renderSettingsView();
      };
    }
    var resetDeadBtn = document.getElementById("set-reset-dead");
    if (resetDeadBtn) {
      resetDeadBtn.onclick = function () {
        store.clearDeadChannels();
        showToast("Lista de canales caídos restablecida", "success");
      };
    }
    var saveTmdbBtn = document.getElementById("set-save-tmdb-btn");
    if (saveTmdbBtn) {
      saveTmdbBtn.onclick = function () {
        var keyVal = (document.getElementById("set-tmdb-key").value || "").trim();
        store.updateSettings({ tmdbApiKey: keyVal });
        showToast(keyVal ? "Clave TMDB guardada" : "Usando IMDb + Wikipedia ES sin clave", "success");
      };
    }
    var checkUpdateBtn = document.getElementById("set-check-update-btn");
    if (checkUpdateBtn) {
      checkUpdateBtn.onclick = function () { checkOtaUpdates(false); };
    }
    var pinBtn = document.getElementById("set-pin-btn");
    if (pinBtn) {
      pinBtn.onclick = function () {
        var curPin = (store.getSettings().parentalPin || "").trim();
        if (curPin) {
          openPinModal({
            title: "Desactivar PIN Parental",
            sub: "Ingresa tu PIN actual para desactivarlo.",
            expectedPin: curPin,
            onSuccess: function () {
              store.updateSettings({ parentalPin: "" });
              renderSettingsView();
              showToast("PIN Parental desactivado", "info");
            }
          });
        } else {
          openPinModal({
            title: "Crear PIN Parental (4 dígitos)",
            sub: "Este PIN protegerá Ajustes y los perfiles adultos.",
            onSuccess: function (newPin) {
              store.updateSettings({ parentalPin: newPin });
              renderSettingsView();
              showToast("PIN Parental activado", "success");
            }
          });
        }
      };
    }
    var syncExportBtn = document.getElementById("set-sync-export-btn");
    if (syncExportBtn) {
      syncExportBtn.onclick = function () {
        var code = store.exportSyncCode ? store.exportSyncCode() : "";
        var syncIn = document.getElementById("set-sync-code-input");
        if (syncIn) syncIn.value = code;
        if (code && global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
          global.navigator.clipboard.writeText(code).catch(function () {});
        }
        showToast("Código de sincronización generado y copiado", "success");
      };
    }
    var syncImportBtn = document.getElementById("set-sync-import-btn");
    if (syncImportBtn) {
      syncImportBtn.onclick = function () {
        var syncIn = document.getElementById("set-sync-code-input");
        var raw = syncIn ? syncIn.value.trim() : "";
        var res = store.importSyncCode ? store.importSyncCode(raw) : { ok: false, error: "No disponible" };
        if (!res.ok) {
          showToast(res.error || "Código inválido", "error");
          return;
        }
        renderHomeView();
        renderLiveView();
        showToast("Sincronizado: " + res.favsCount + " favs · " + res.historyCount + " historial · " + res.channelsCount + " canales TV", "success");
      };
    }
    var openProfilesBtn = document.getElementById("set-open-profiles-btn");
    if (openProfilesBtn) openProfilesBtn.onclick = openProfilesModal;
    var diagBtn = document.getElementById("set-diag-btn");
    if (diagBtn) diagBtn.onclick = runApiDiagnostics;
    var openM3uBtn = document.getElementById("set-open-m3u-btn");
    if (openM3uBtn) openM3uBtn.onclick = openAddonsModal;
    var demoBtn = document.getElementById("set-demo-hls-btn");
    if (demoBtn) demoBtn.onclick = function () { eng.openChannelFullscreen(cfg.DEMO_HLS_STREAM, [cfg.DEMO_HLS_STREAM], 0); };
    var vodAddBtn = document.getElementById("vod-src-add-btn");
    if (vodAddBtn) {
      vodAddBtn.onclick = function () {
        var nameIn = document.getElementById("vod-src-name");
        var urlIn = document.getElementById("vod-src-url");
        var url = urlIn ? urlIn.value.trim() : "";
        var name = (nameIn && nameIn.value.trim()) || "Fuente VOD";
        if (!/^https?:\/\//i.test(url)) {
          showToast("Ingresa una URL http:// o https:// válida", "error");
          return;
        }
        var newSrc = { id: "vod-" + Date.now(), name: name, url: url, enabled: true };
        api.fetchCustomVodSource(newSrc).then(function (items) {
          var list = store.getVodSources();
          list.push(newSrc);
          store.saveVodSources(list);
          if (nameIn) nameIn.value = "";
          if (urlIn) urlIn.value = "";
          renderVodSourcesList();
          showToast("Fuente VOD agregada (" + items.length + " títulos)", "success");
        }).catch(function (err) {
          showToast("No se pudo leer la fuente VOD: " + err.message, "error");
        });
      };
    }
    var clearCacheBtn = document.getElementById("set-clear-cache-btn");
    if (clearCacheBtn) {
      clearCacheBtn.onclick = function () {
        store.clearCatalogCache().then(function () {
          showToast("Caché reiniciada. Recargando...", "info");
          setTimeout(function () { global.location.reload(); }, 600);
        });
      };
    }
    var clearImgCacheBtn = document.getElementById("set-clear-img-cache-btn");
    if (clearImgCacheBtn) {
      clearImgCacheBtn.onclick = function () {
        if (global.__OPENPLAYER_APK__ || api.hasLocalProxy()) {
          fetch("/api/cache-clear", { cache: "no-store" })
            .then(function () {
              refreshImageCacheStatus();
              showToast("Caché offline de carátulas vaciado", "success");
            })
            .catch(function () {
              showToast("No se pudo limpiar el caché", "error");
            });
          return;
        }
        if (global.caches && typeof global.caches.delete === "function") {
          global.caches.delete("bora-posters-v1").then(function () {
            refreshImageCacheStatus();
            showToast("Caché Service Worker de carátulas vaciado", "success");
          });
        }
      };
    }
  }

  function startClock() {
    var clockEl = document.getElementById("mini-clock");
    var topClockEl = document.getElementById("topbar-clock");
    function tick() {
      var val = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (clockEl) clockEl.textContent = val;
      if (topClockEl) topClockEl.textContent = val;
    }
    tick();
    setInterval(tick, 15000);
  }

  function startHeroAutoRotate() {
    if (isLowPowerMode()) return;
    setInterval(function () {
      if (isLowPowerMode()) return;
      if (uiState.activeView !== "home" || uiState.heroPaused || !uiState.heroItems.length) return;
      renderHeroSlide(uiState.heroIdx + 1);
    }, 8000);
  }

  function setupHomeTvScrollPause() {
    var vp = document.getElementById("main-viewport");
    if (!vp) return;
    vp.addEventListener("scroll", function () {
      if (uiState.activeView !== "home" || !isLowPowerMode()) return;
      if (vp.scrollTop > 300) {
        if (!homePausedByScroll) {
          homePausedByScroll = true;
          eng.stopHomeLivePlayer();
        }
      } else if (vp.scrollTop < 100 && homePausedByScroll) {
        homePausedByScroll = false;
        var ch = uiState.homeChannels && uiState.homeChannels[uiState.homeChannelIdx];
        if (ch) playHomeChannelDirect(ch);
      }
    }, { passive: true });
  }

  function registerServiceWorker() {
    if (!global.navigator || !global.navigator.serviceWorker) return;
    var loc = global.location;
    if (!loc) return;
    if (loc.hostname === "127.0.0.1" && global.__OPENPLAYER_APK__) return;
    if (loc.protocol !== "https:" && loc.hostname !== "localhost") return;
    global.navigator.serviceWorker.register("./sw.js").catch(function () {});
  }

  function prewarmTopPosters() {
    var pool = [];
    if (Array.isArray(api.state.popularMovies)) pool = pool.concat(api.state.popularMovies.slice(0, 20));
    if (Array.isArray(api.state.movies)) pool = pool.concat(api.state.movies.slice(0, 25));
    if (Array.isArray(api.state.series)) pool = pool.concat(api.state.series.slice(0, 15));
    var seen = Object.create(null);
    var urls = [];
    var isLow = isLowPowerMode();
    var useApkCache = !!(global.__OPENPLAYER_APK__ || api.hasLocalProxy());
    for (var i = 0; i < pool.length && urls.length < 60; i++) {
      var it = pool[i];
      if (!it || !it.img || seen[it.img]) continue;
      seen[it.img] = true;
      var u = it.img;
      if (/^https?:\/\//i.test(u)) {
        if (isLow) u = u.replace("/t/p/w500/", "/t/p/w185/").replace("/t/p/w342/", "/t/p/w185/");
        urls.push(useApkCache ? ("/img-cache?u=" + encodeURIComponent(u)) : u);
      }
    }
    var idx = 0;
    function step() {
      if (idx >= urls.length) return;
      for (var b = 0; b < 2 && idx < urls.length; b++, idx++) {
        var img = new Image();
        img.referrerPolicy = "no-referrer";
        img.src = urls[idx];
      }
      if (idx < urls.length) setTimeout(step, 350);
    }
    if (urls.length) step();
  }

  function compareSemver(a, b) {
    var pa = String(a || "0").split(".").map(function (x) { return parseInt(x, 10) || 0; });
    var pb = String(b || "0").split(".").map(function (x) { return parseInt(x, 10) || 0; });
    for (var i = 0; i < 3; i++) {
      if ((pa[i] || 0) > (pb[i] || 0)) return 1;
      if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    }
    return 0;
  }

  function checkOtaUpdates(silent) {
    var s = store.getSettings();
    var updInput = document.getElementById("set-update-url");
    var urlVal = (updInput && updInput.value ? updInput.value.trim() : "") || (s.updateFeedUrl || "");
    if (updInput && updInput.value) store.updateSettings({ updateFeedUrl: urlVal });
    if (!/^https?:\/\//i.test(urlVal)) {
      if (!silent) showToast("Versión actual: v" + APP_VERSION + ". Ingresa un enlace version.json.", "info");
      return;
    }
    fetch(urlVal, { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (info) {
        if (info && info.version && compareSemver(info.version, APP_VERSION) > 0) {
          showToast("Nueva actualización disponible: v" + info.version, "success");
          if (!silent && isApkRuntime() && info.apkUrl && global.OpenPlayerAndroid && typeof global.OpenPlayerAndroid.openUpdateUrl === "function") {
            global.OpenPlayerAndroid.openUpdateUrl(info.apkUrl);
          } else if (!silent && info.apkUrl && !isApkRuntime()) {
            global.open(info.apkUrl, "_blank", "noopener");
          }
        } else if (!silent) {
          showToast("Ya tienes la versión más reciente (v" + APP_VERSION + ")", "success");
        }
      })
      .catch(function () {
        if (!silent) showToast("No se pudo consultar el servidor de actualizaciones", "error");
      });
  }

  function setupPwaInstallPrompt() {
    global.addEventListener("beforeinstallprompt", function (ev) {
      ev.preventDefault();
      deferredInstallPrompt = ev;
      var btn = document.getElementById("topbar-install-btn");
      if (btn) btn.classList.remove("hidden");
    });
    global.addEventListener("appinstalled", function () {
      deferredInstallPrompt = null;
      var btn = document.getElementById("topbar-install-btn");
      if (btn) btn.classList.add("hidden");
    });
  }

  function init() {
    registerServiceWorker();
    var verLbl = document.getElementById("settings-version-label");
    if (verLbl) verLbl.textContent = "(v" + APP_VERSION + ")";
    setupPwaInstallPrompt();
    applyUiLanguage();
    applyLowPowerMode();
    if (isLowPowerMode()) {
      uiState.moviesRenderCount = 21;
      uiState.seriesRenderCount = 21;
      uiState.animeRenderCount = 21;
    }
    updateTopbarProfileUI();
    eng.applySubtitleStyle();
    eng.enforceSubtitleState();
    eng.bindEvents();
    global.OpenPlayerNav.init();
    bindStaticUiControls();
    setupHomeTvScrollPause();
    startClock();
    startHeroAutoRotate();
    setTimeout(function () {
      if (global.OpenPlayerNav && global.OpenPlayerNav.ensureInitialFocus) {
        global.OpenPlayerNav.ensureInitialFocus();
      }
    }, 350);

    api.onSync(function (eventType) {
      updateSyncPill();
      if (eventType === "live-ready") {
        var splash = document.getElementById("splash-screen");
        if (splash) splash.classList.add("is-done");
        if (uiState.activeView === "home") renderHomeMagisStage(false);
      }
      if (uiState.activeView === "home" && (eventType === "hydrated" || eventType === "ready" || eventType === "releases" || eventType === "genres" || eventType === "animes" || eventType === "novels")) {
        scheduleHomeRender();
      } else if (uiState.activeView === "movies" && (uiState.moviesFilter === "all" || uiState.moviesFilter === "popular")) {
        renderMoviesGrid(false);
      } else if (uiState.activeView === "series") {
        renderSeriesFilters();
        renderSeriesGrid(false);
      } else if (uiState.activeView === "anime") {
        renderAnimeFilters();
        renderAnimeGrid(false);
      } else if (uiState.activeView === "novels") {
        renderNovelsFilters();
        renderNovelsGrid(false);
      } else if (uiState.activeView === "live" && (eventType === "channels" || eventType === "iptv-cat")) {
        renderLiveView();
      } else if (uiState.activeView === "search" && eventType !== "sync-status") {
        renderSearchView();
      }
    });

    api.initCatalog().finally(function () {
      var splash = document.getElementById("splash-screen");
      if (splash) splash.classList.add("is-done");
      if (uiState.activeView === "home") {
        renderHomeMagisStage(false);
        scheduleHomeRender();
      }
    });

    setTimeout(function () {
      var splash = document.getElementById("splash-screen");
      if (splash) splash.classList.add("is-done");
    }, 450);

    setTimeout(function () { checkOtaUpdates(true); }, 5500);
    setTimeout(function () {
      if (cfg && typeof cfg.probeBestEmbedServer === "function") {
        cfg.probeBestEmbedServer();
      }
    }, 1500);
  }

  document.addEventListener("DOMContentLoaded", init);

  global.OpenPlayerUI = {
    navigateTo: navigateTo,
    showToast: showToast,
    updatePreviewFromCard: updatePreviewFromCard,
    selectHomeChannelByIndex: selectHomeChannelByIndex,
    playHomeChannelDirect: playHomeChannelDirect,
    closeDetailModal: closeDetailModal,
    openCategoriesModal: openCategoriesModal,
    openProfilesModal: openProfilesModal,
    resumeActiveLiveView: resumeActiveLiveView,
    refreshContinueRails: function () {
      if (uiState.activeView === "home") renderHomeView();
      if (uiState.activeView === "mylist") renderMyListView();
    }
  };
})(window);
