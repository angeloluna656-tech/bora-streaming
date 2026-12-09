(function (global) {
  "use strict";

  var cfg = global.OpenPlayerConfig;
  var store = global.OpenPlayerStorage;

  var localServerInfo = null;

  function isStaticHosted() {
    return !!(global.location && /\.github\.io$/i.test(global.location.hostname || ""));
  }

  function hasLocalProxy() {
    return !!(localServerInfo && localServerInfo.hasProxy !== false);
  }

  function detectLocalServer() {
    if (localServerInfo !== null) return Promise.resolve(localServerInfo);
    if (isStaticHosted() || !global.location || !/^https?:/i.test(global.location.protocol)) {
      localServerInfo = false;
      return Promise.resolve(false);
    }
    return fetch("/api/network-info", { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("no-local");
        return r.json();
      })
      .then(function (info) {
        localServerInfo = (info && info.ok) ? info : false;
        return localServerInfo;
      })
      .catch(function () {
        localServerInfo = false;
        return false;
      });
  }

  function escapeXml(str) {
    return String(str || "").replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[ch];
    });
  }

  function makeChannelBadgeSvg(name, category) {
    var clean = String(name || "TV").trim();
    var u = clean.toUpperCase();
    var catU = String(category || "").toUpperCase();
    var bg1 = "#1e3a8a";
    var bg2 = "#0f172a";

    if (/DEPORT|SPORT|ESPN|FOX|TYC|TUDN|LIGA/i.test(u + " " + catU)) {
      bg1 = "#dc2626"; bg2 = "#7f1d1d";
    } else if (/NOTIC|NEWS|24H|ADN|CNN|RT|FRANCE/i.test(u + " " + catU)) {
      bg1 = "#0284c7"; bg2 = "#0c4a6e";
    } else if (/CINE|MOVIE|PELI|AMC|FX|TNT|HBO|AXN/i.test(u + " " + catU)) {
      bg1 = "#7c3aed"; bg2 = "#3b0764";
    } else if (/KID|ANIM|CARTOON|INFANTIL|NICK|DISNEY/i.test(u + " " + catU)) {
      bg1 = "#d97706"; bg2 = "#78350f";
    } else if (/MUSI|CONCERT|FESTIVAL|MTV|RADIO/i.test(u + " " + catU)) {
      bg1 = "#059669"; bg2 = "#064e3b";
    }

    var words = u.replace(/[^A-Z0-9ÁÉÍÓÚÑ\s]/g, " ").trim().split(/\s+/).filter(Boolean);
    var line1 = escapeXml((words[0] || "TV").slice(0, 7));
    var line2 = escapeXml(words[1] ? words[1].slice(0, 7) : "HD");
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64" viewBox="0 0 96 64">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="' + bg1 + '"/><stop offset="100%" stop-color="' + bg2 + '"/>' +
      "</linearGradient></defs>" +
      '<rect width="96" height="64" rx="10" fill="url(#g)"/>' +
      '<text x="48" y="30" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="900" font-size="' + (line1.length > 5 ? "14" : "18") + '" fill="#ffffff">' + line1 + "</text>" +
      '<text x="48" y="49" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="800" font-size="12" fill="rgba(255,255,255,0.88)">' + line2 + "</text>" +
      "</svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function makeSvgPoster(title, year, kind, category) {
    if (kind === "channel") return makeChannelBadgeSvg(title, category);
    var safeTitle = escapeXml((title || "Bora Streaming").slice(0, 46));
    var safeYear = escapeXml(year ? String(year) : "HD");
    var safeKind = escapeXml(kind === "tv" ? "SERIE" : "PELÍCULA");
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#1c2b4f"/><stop offset="55%" stop-color="#0f1629"/><stop offset="100%" stop-color="#040714"/>' +
      "</linearGradient></defs>" +
      '<rect width="300" height="450" fill="url(#g)"/>' +
      '<circle cx="150" cy="175" r="52" fill="#0072d2" opacity="0.24"/>' +
      '<path d="M136 150v50l42-25-42-25z" fill="#38bdf8"/>' +
      '<text x="24" y="340" fill="#7dd3fc" font-family="Segoe UI,sans-serif" font-size="14" font-weight="700">' + safeKind + " · " + safeYear + "</text>" +
      '<text x="24" y="376" fill="#f9f9f9" font-family="Segoe UI,sans-serif" font-size="20" font-weight="800">' + safeTitle + "</text>" +
      "</svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function normalizeImageUrl(raw, apiBase) {
    if (!raw || typeof raw !== "string") return "";
    var trimmed = raw.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed)) return trimmed;
    if (trimmed.indexOf("//") === 0) return "https:" + trimmed;
    if (trimmed.indexOf("/t/p/") === 0) return "https://image.tmdb.org" + trimmed;
    if (trimmed[0] === "/") return (apiBase || cfg.DEFAULT_API_BASE).replace(/\/$/, "") + trimmed;
    if (/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(trimmed)) {
      return "https://image.tmdb.org/t/p/w500/" + trimmed;
    }
    return trimmed;
  }

  function extractImageCandidates(item, apiBase) {
    var base = apiBase || cfg.DEFAULT_API_BASE;
    var fields = ["img", "poster", "poster_path", "backdrop", "backdrop_path", "cover", "logo", "image", "thumb", "thumbnail"];
    var urls = [];
    var isLow = false;
    try { isLow = !!store.getSettings().lowPowerMode; } catch (_) {}
    var useApkImgCache = !!(global.__OPENPLAYER_APK__ || hasLocalProxy());
    if (item && typeof item === "object") {
      fields.forEach(function (f) {
        var val = item[f];
        if (typeof val === "string") {
          var norm = normalizeImageUrl(val, base);
          if (norm && (f === "img" || f === "poster" || f === "poster_path" || f === "thumb" || f === "thumbnail")) {
            if (isLow) {
              norm = norm.replace("/t/p/w500/", "/t/p/w185/").replace("/t/p/w342/", "/t/p/w185/");
            } else {
              norm = norm.replace("/t/p/w500/", "/t/p/w342/");
            }
          }
          if (norm && urls.indexOf(norm) === -1) urls.push(norm);
        }
      });
    }
    var expanded = [];
    urls.forEach(function (u) {
      if (useApkImgCache && /^https?:\/\//i.test(u)) {
        expanded.push("/img-cache?u=" + encodeURIComponent(u));
      }
      expanded.push(u);
      if (!isLow && /^https?:\/\//i.test(u) && u.indexOf("wsrv.nl") === -1) {
        expanded.push("https://wsrv.nl/?url=" + encodeURIComponent(u) + "&w=500&output=webp");
      }
    });
    expanded.push(makeSvgPoster(item && item.name, item && item.year, item && item.kind, item && item.category));
    return expanded;
  }

  function attachImageWithFallback(imgEl, item) {
    if (!imgEl) return;
    var candidates = extractImageCandidates(item);
    var idx = 0;
    var isLow = false;
    try { isLow = !!store.getSettings().lowPowerMode; } catch (_) {}
    imgEl.referrerPolicy = "no-referrer";
    imgEl.loading = "lazy";
    imgEl.decoding = "async";
    if (!isLow) {
      imgEl.classList.remove("is-loaded");
      if (imgEl.parentElement) imgEl.parentElement.classList.add("is-shimmer");
    } else {
      imgEl.classList.add("is-loaded");
    }

    imgEl.onload = function () {
      imgEl.classList.add("is-loaded");
      if (imgEl.parentElement) imgEl.parentElement.classList.remove("is-shimmer");
    };
    imgEl.onerror = function () {
      idx += 1;
      if (idx < candidates.length) {
        imgEl.src = candidates[idx];
      } else {
        imgEl.classList.add("is-loaded");
        if (imgEl.parentElement) imgEl.parentElement.classList.remove("is-shimmer");
      }
    };
    imgEl.src = candidates[0];
  }

  function buildUrl(path) {
    var settings = store.getSettings();
    var base = (settings.apiBase || cfg.DEFAULT_API_BASE).replace(/\/$/, "");
    if (/^https?:\/\//i.test(path)) return path;
    return base + (path.charAt(0) === "/" ? path : "/" + path);
  }

  function fetchWithTimeout(url, timeoutMs) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs || 12000) : null;
    return fetch(url, {
      signal: controller ? controller.signal : undefined,
      headers: { "Accept": "application/json, text/plain, */*" }
    }).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  var openplayerCooldownUntil = 0;

  function isOpenPlayerUrl(targetUrl) {
    var base = "";
    try {
      base = (store.getSettings().apiBase || cfg.DEFAULT_API_BASE || "").toLowerCase();
    } catch (_) {}
    var u = String(targetUrl || "").toLowerCase();
    return u.indexOf("openplayer.sbs") !== -1 || (base && u.indexOf(base) === 0);
  }

  function fetchTextResilient(targetUrl, timeoutMs) {
    var isOp = isOpenPlayerUrl(targetUrl);
    if (isOp && Date.now() < openplayerCooldownUntil) {
      return Promise.reject(new Error("HTTP 429 cooldown"));
    }
    return fetchWithTimeout(targetUrl, timeoutMs).then(function (res) {
      if (res.status === 429 && isOp) {
        openplayerCooldownUntil = Date.now() + 25000;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.text();
    }).catch(function (err) {
      if (isOp && (!err || /429|Failed to fetch|NetworkError|Load failed/i.test(String(err.message || err)))) {
        openplayerCooldownUntil = Date.now() + 25000;
      }
      var settings = store.getSettings();
      var customProxy = (settings.corsProxy || "").trim();
      var proxyUrl = "";
      if (customProxy) {
        proxyUrl = customProxy + encodeURIComponent(targetUrl);
      } else if (hasLocalProxy()) {
        proxyUrl = "/proxy?url=" + encodeURIComponent(targetUrl);
      }
      if (!proxyUrl) throw err;
      return fetchWithTimeout(proxyUrl, timeoutMs).then(function (res2) {
        if (!res2.ok) throw new Error("Proxy HTTP " + res2.status);
        return res2.text();
      });
    });
  }

  function fetchJson(path, timeoutMs) {
    var url = buildUrl(path);
    return fetchTextResilient(url, timeoutMs || 12000).then(function (txt) {
      return JSON.parse(txt);
    });
  }

  function normalizeMovie(raw, extraGenre) {
    var genres = Array.isArray(raw.genres) ? raw.genres.slice() : [];
    if (extraGenre && genres.indexOf(extraGenre) === -1) genres.push(extraGenre);
    return {
      id: String(raw.id),
      kind: "movie",
      name: String(raw.name || "Sin título"),
      img: raw.img || "",
      year: raw.year ? Number(raw.year) : null,
      embed: raw.embed || buildUrl("/e/movie/" + raw.id),
      genres: genres
    };
  }

  function isEpisodicKind(kind) {
    return kind === "tv" || kind === "anime" || kind === "novel";
  }

  function normalizeSeriesSummary(raw, kind) {
    var k = kind || "tv";
    var basePath = k === "anime" ? "/api/anime/" : k === "novel" ? "/api/novel/" : "/api/tv/";
    var fallbackTitle = k === "anime" ? "Anime" : k === "novel" ? "Novela" : "Serie";
    return {
      id: String(raw.id),
      kind: k,
      name: String(raw.name || fallbackTitle),
      img: raw.img || "",
      year: raw.year ? Number(raw.year) : null,
      path: raw.path || (basePath + raw.id),
      genres: Array.isArray(raw.genres) ? raw.genres.slice() : (k === "anime" ? ["animacion"] : k === "novel" ? ["drama", "romance"] : [])
    };
  }

  function normalizeAnimeSummary(raw) {
    return normalizeSeriesSummary(raw, "anime");
  }

  function normalizeNovelSummary(raw) {
    return normalizeSeriesSummary(raw, "novel");
  }

  function normalizeChannel(raw, sourceLabel) {
    var url = raw.streamUrl || raw.embed || raw.url || "";
    var isEmbed = /openplayer\.sbs\/e\//i.test(url) || (!/\.(m3u8|ts|mp4|webm)(?:$|\?)/i.test(url) && !raw.isM3U && !raw.streamUrl);
    return {
      id: String(raw.id || url || raw.name),
      kind: "channel",
      name: String(raw.name || "Canal"),
      img: raw.img || raw.logo || "",
      category: String(raw.category || "GENERAL").toUpperCase(),
      categoryId: raw.categoryId || "",
      categoryName: raw.categoryName || sourceLabel || "TV en Vivo",
      embed: isEmbed ? url : "",
      streamUrl: isEmbed ? "" : url,
      source: raw.source || sourceLabel || "OpenPlayer TV"
    };
  }

  function fetchMoviesPage(page, opts) {
    opts = opts || {};
    var qs = ["page=" + (page || 1), "limit=" + cfg.PAGE_LIMIT];
    if (opts.genre) qs.push("genre=" + encodeURIComponent(opts.genre));
    if (opts.year) qs.push("year=" + encodeURIComponent(opts.year));
    return fetchJson("/api/movies?" + qs.join("&")).then(function (data) {
      var items = (data && Array.isArray(data.items) ? data.items : []).map(function (it) {
        return normalizeMovie(it, opts.genre || null);
      });
      return {
        items: items,
        page: Number(data && data.page || page || 1),
        pages: Number(data && data.pages || 1),
        total: Number(data && data.total || items.length)
      };
    });
  }

  function fetchSeriesPage(page, opts) {
    opts = opts || {};
    var qs = ["page=" + (page || 1), "limit=" + cfg.PAGE_LIMIT];
    if (opts.year) qs.push("year=" + encodeURIComponent(opts.year));
    return fetchJson("/api/tv?" + qs.join("&")).then(function (data) {
      var items = (data && Array.isArray(data.items) ? data.items : []).map(function (it) {
        return normalizeSeriesSummary(it, "tv");
      });
      return {
        items: items,
        page: Number(data && data.page || page || 1),
        pages: Number(data && data.pages || 1),
        total: Number(data && data.total || items.length)
      };
    });
  }

  function fetchAnimePage(page, opts) {
    opts = opts || {};
    var qs = ["page=" + (page || 1), "limit=" + cfg.PAGE_LIMIT];
    if (opts.year) qs.push("year=" + encodeURIComponent(opts.year));
    return fetchJson("/api/animes?" + qs.join("&")).then(function (data) {
      var items = (data && Array.isArray(data.items) ? data.items : []).map(normalizeAnimeSummary);
      return {
        items: items,
        page: Number(data && data.page || page || 1),
        pages: Number(data && data.pages || 1),
        total: Number(data && data.total || items.length)
      };
    });
  }

  function fetchNovelsPage(page, opts) {
    opts = opts || {};
    var qs = ["page=" + (page || 1), "limit=" + cfg.PAGE_LIMIT];
    if (opts.year) qs.push("year=" + encodeURIComponent(opts.year));
    return fetchJson("/api/novels?" + qs.join("&")).then(function (data) {
      var items = (data && Array.isArray(data.items) ? data.items : []).map(normalizeNovelSummary);
      return {
        items: items,
        page: Number(data && data.page || page || 1),
        pages: Number(data && data.pages || 1),
        total: Number(data && data.total || items.length)
      };
    });
  }

  function fetchMovieGenresIndex() {
    return fetchJson("/api/movies", 8000).then(function (data) {
      if (data && Array.isArray(data.genres)) {
        data.genres.forEach(function (g) {
          if (g && g.name) state.genreTotals[g.name] = Number(g.total || 0);
        });
        emitSyncEvent("genre-totals");
      }
      return state.genreTotals;
    }).catch(function () { return state.genreTotals; });
  }

  function fetchMovieDetail(id) {
    var key = String(id || "");
    if (!key) return Promise.resolve(null);
    return fetchJson("/api/movie/" + encodeURIComponent(key), 9000).catch(function () { return null; });
  }

  var metaInflight = Object.create(null);

  function cleanMediaTitle(title) {
    return String(title || "")
      .replace(/\s*\(\d{4}\)\s*$/g, "")
      .replace(/\s*\[[^\]]+\]\s*/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function translateEnToEs(text) {
    var clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return Promise.resolve("");
    var snippet = clean.length > 480 ? clean.slice(0, 477) + "..." : clean;
    var url = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(snippet) + "&langpair=en|es";
    return fetchTextResilient(url, 7000).then(function (raw) {
      var parsed = JSON.parse(raw);
      var out = parsed && parsed.responseData && parsed.responseData.translatedText ? String(parsed.responseData.translatedText).trim() : "";
      if (!out || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID/i.test(out)) return "";
      return out;
    }).catch(function () { return ""; });
  }

  function fetchWikipediaEsSummary(title, kind, year) {
    var clean = cleanMediaTitle(title);
    if (!clean) return Promise.resolve("");
    var suffix = kind === "anime" ? " anime" : kind === "novel" ? " telenovela" : kind === "tv" ? " serie" : " pelicula";
    var searchQ = clean + suffix;
    var searchUrl = "https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=" + encodeURIComponent(searchQ) + "&srlimit=3&format=json&origin=*";
    return fetchTextResilient(searchUrl, 7000).then(function (raw) {
      var parsed = JSON.parse(raw);
      var hits = parsed && parsed.query && Array.isArray(parsed.query.search) ? parsed.query.search : [];
      if (!hits.length) return "";
      var chosen = hits[0];
      if (year) {
        var yStr = String(year);
        var byYear = hits.find(function (h) {
          return String(h.snippet || "").indexOf(yStr) !== -1 || String(h.title || "").indexOf(yStr) !== -1;
        });
        if (byYear) chosen = byYear;
      }
      var pageTitle = String(chosen.title || "").replace(/\s+/g, "_");
      if (!pageTitle) return "";
      return fetchTextResilient("https://es.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(pageTitle), 7000)
        .then(function (sumRaw) {
          var sum = JSON.parse(sumRaw);
          var ext = sum && sum.extract ? String(sum.extract).trim() : "";
          if (!ext || ext.length < 25) return "";
          return ext.length > 430 ? ext.slice(0, 427) + "..." : ext;
        });
    }).catch(function () { return ""; });
  }

  function fetchCinemetaMeta(title, kind, year) {
    var clean = cleanMediaTitle(title);
    if (!clean) return Promise.resolve(null);
    var cmType = isEpisodicKind(kind) ? "series" : "movie";
    function searchQuery(qStr) {
      var searchUrl = "https://v3-cinemeta.strem.io/catalog/" + cmType + "/top/search=" + encodeURIComponent(qStr) + ".json";
      return fetchTextResilient(searchUrl, 8000).then(function (raw) {
        var data = JSON.parse(raw);
        return (data && Array.isArray(data.metas)) ? data.metas : [];
      }).catch(function () { return []; });
    }
    return searchQuery(clean).then(function (metas) {
      if (!metas.length && clean.indexOf(":") !== -1) {
        return searchQuery(clean.split(":")[0].trim());
      }
      return metas;
    }).then(function (metas) {
      if (!metas.length) return null;
      var chosen = metas[0];
      if (year) {
        var targetYear = Number(year);
        var exact = metas.find(function (m) {
          var rYear = Number(String(m.releaseInfo || "").slice(0, 4));
          return rYear && Math.abs(rYear - targetYear) <= 1;
        });
        if (exact) chosen = exact;
      }
      var metaId = chosen.imdb_id || chosen.id;
      if (!metaId) return null;
      return fetchTextResilient("https://v3-cinemeta.strem.io/meta/" + cmType + "/" + encodeURIComponent(metaId) + ".json", 8000)
        .then(function (mRaw) {
          var mParsed = JSON.parse(mRaw);
          return (mParsed && mParsed.meta) ? mParsed.meta : chosen;
        })
        .catch(function () { return chosen; });
    }).catch(function () { return null; });
  }

  function applyMetaToItem(item, meta) {
    if (!item || !meta) return;
    if (meta.imdbRating) item.imdbRating = meta.imdbRating;
    if (meta.synopsisEs) item.synopsisEs = meta.synopsisEs;
    if (meta.runtime) item.runtime = meta.runtime;
    if (meta.backdrop) item.backdrop = meta.backdrop;
    if (meta.trailerYoutubeId) item.trailerYoutubeId = meta.trailerYoutubeId;
    var mapObj = item.kind === "tv"
      ? state.seriesMap
      : item.kind === "anime"
        ? state.animesMap
        : item.kind === "novel"
          ? state.novelsMap
          : state.moviesMap;
    if (mapObj[item.id]) {
      Object.assign(mapObj[item.id], {
        imdbRating: meta.imdbRating || mapObj[item.id].imdbRating || null,
        synopsisEs: meta.synopsisEs || mapObj[item.id].synopsisEs || "",
        runtime: meta.runtime || mapObj[item.id].runtime || "",
        backdrop: meta.backdrop || mapObj[item.id].backdrop || "",
        trailerYoutubeId: meta.trailerYoutubeId || mapObj[item.id].trailerYoutubeId || ""
      });
    }
  }

  function fetchMediaMetadata(item) {
    if (!item || !item.id || item.kind === "channel") return Promise.resolve(null);
    var cacheKey = String(item.kind || "movie") + ":" + String(item.id);
    if (metaInflight[cacheKey]) return metaInflight[cacheKey];

    var p = store.getMediaMeta(item.kind, item.id).then(function (cached) {
      if (cached && (cached.synopsisEs || cached.imdbRating)) {
        applyMetaToItem(item, cached);
        return cached;
      }

      var settings = store.getSettings();
      var tmdbKey = (settings.tmdbApiKey || "").trim();

      if (tmdbKey && /^\d+$/.test(String(item.id))) {
        var tmdbType = isEpisodicKind(item.kind) ? "tv" : "movie";
        var tmdbUrl = "https://api.themoviedb.org/3/" + tmdbType + "/" + encodeURIComponent(item.id) +
          "?api_key=" + encodeURIComponent(tmdbKey) + "&language=es-ES&append_to_response=credits,videos";
        return fetchTextResilient(tmdbUrl, 9000).then(function (raw) {
          var d = JSON.parse(raw);
          var cast = (d.credits && Array.isArray(d.credits.cast) ? d.credits.cast : []).slice(0, 5).map(function (c) { return c.name; });
          var dirs = (d.credits && Array.isArray(d.credits.crew) ? d.credits.crew : []).filter(function (c) { return c.job === "Director"; }).slice(0, 2).map(function (c) { return c.name; });
          var vids = d.videos && Array.isArray(d.videos.results) ? d.videos.results : [];
          var yt = vids.find(function (v) { return v.site === "YouTube" && v.type === "Trailer"; }) || vids.find(function (v) { return v.site === "YouTube"; });
          var rt = d.runtime ? (d.runtime + " min") : ((Array.isArray(d.episode_run_time) && d.episode_run_time[0]) ? (d.episode_run_time[0] + " min") : "");
          var out = {
            imdbRating: d.vote_average ? Number(d.vote_average).toFixed(1) : null,
            voteSource: "TMDB",
            runtime: rt,
            synopsisEs: String(d.overview || "").trim(),
            genres: Array.isArray(d.genres) ? d.genres.map(function (g) { return g.name; }) : (item.genres || []),
            director: dirs,
            cast: cast,
            backdrop: d.backdrop_path ? ("https://image.tmdb.org/t/p/w1280" + d.backdrop_path) : "",
            trailerYoutubeId: yt && yt.key ? yt.key : "",
            imdbId: d.imdb_id || ""
          };
          store.saveMediaMeta(item.kind, item.id, out);
          applyMetaToItem(item, out);
          return out;
        }).catch(function () { return null; });
      }

      var detailP = item.kind === "movie" ? fetchMovieDetail(item.id) : Promise.resolve(null);
      var cmP = fetchCinemetaMeta(item.name, item.kind, item.year);

      return Promise.all([detailP, cmP]).then(function (pair) {
        var opDetail = pair[0];
        var cm = pair[1];
        var genres = (opDetail && Array.isArray(opDetail.genres) && opDetail.genres.length)
          ? opDetail.genres
          : ((cm && Array.isArray(cm.genres) && cm.genres.length) ? cm.genres : (item.genres || []));
        var rating = (cm && cm.imdbRating && !isNaN(Number(cm.imdbRating))) ? Number(cm.imdbRating).toFixed(1) : null;
        var runtime = cm && cm.runtime ? String(cm.runtime) : "";
        var director = cm && Array.isArray(cm.director) ? cm.director.slice(0, 3) : [];
        var cast = cm && Array.isArray(cm.cast) ? cm.cast.slice(0, 5) : [];
        var backdrop = cm && cm.background ? normalizeImageUrl(cm.background) : "";
        var trailerId = (cm && Array.isArray(cm.trailers) && cm.trailers[0] && cm.trailers[0].source) ? String(cm.trailers[0].source) : "";
        var enDesc = cm && cm.description ? String(cm.description).trim() : "";

        var synPromise = enDesc
          ? translateEnToEs(enDesc).then(function (tr) {
              if (tr) return tr;
              return fetchWikipediaEsSummary(item.name, item.kind, item.year).then(function (wiki) {
                return wiki || enDesc;
              });
            })
          : fetchWikipediaEsSummary(item.name, item.kind, item.year);

        return synPromise.then(function (synEs) {
          var finalSyn = synEs || (item.name + (item.year ? " (" + item.year + ")" : "") + (genres.length ? " · Géneros: " + genres.join(", ") + "." : "."));
          var out = {
            imdbRating: rating,
            voteSource: rating ? "IMDb" : "",
            runtime: runtime,
            synopsisEs: finalSyn,
            genres: genres,
            director: director,
            cast: cast,
            backdrop: backdrop,
            trailerYoutubeId: trailerId,
            imdbId: (cm && (cm.imdb_id || cm.id)) || ""
          };
          store.saveMediaMeta(item.kind, item.id, out);
          applyMetaToItem(item, out);
          return out;
        });
      });
    }).catch(function () { return null; }).finally(function () {
      delete metaInflight[cacheKey];
    });

    metaInflight[cacheKey] = p;
    return p;
  }

  function fetchSeriesDetail(id, kind) {
    var mediaKind = isEpisodicKind(kind) ? kind : "tv";
    var key = String(id);
    var cacheKey = mediaKind === "tv" ? key : (mediaKind + ":" + key);
    var apiPrefix = mediaKind === "anime" ? "/api/anime/" : mediaKind === "novel" ? "/api/novel/" : "/api/tv/";
    var embedPrefix = mediaKind === "anime" ? "/e/anime/" : mediaKind === "novel" ? "/e/novel/" : "/e/tv/";
    return store.getSeriesDetail(cacheKey).then(function (cached) {
      if (cached && cached.seasons && cached.seasons.length && Date.now() - (cached.cachedAt || 0) < 6 * 3600 * 1000) {
        return cached;
      }
      return fetchJson(apiPrefix + encodeURIComponent(key)).then(function (data) {
        var rawEps = Array.isArray(data && data.episodes) ? data.episodes : [];
        var seasonsMap = {};
        rawEps.forEach(function (ep) {
          var sNum = Number(ep.season || 1);
          if (!seasonsMap[sNum]) seasonsMap[sNum] = [];
          seasonsMap[sNum].push({
            season: sNum,
            episode: Number(ep.episode || 1),
            name: ep.name || ("Episodio " + (ep.episode || 1)),
            img: ep.img || data.img || "",
            embed: ep.embed || buildUrl(embedPrefix + key + "/" + sNum + "/" + (ep.episode || 1))
          });
        });
        var seasons = Object.keys(seasonsMap).map(Number).sort(function (a, b) { return a - b; }).map(function (sNum) {
          var eps = seasonsMap[sNum].sort(function (a, b) { return a.episode - b.episode; });
          return { season: sNum, episodes: eps };
        });
        var detail = {
          id: key,
          kind: mediaKind,
          name: String(data.name || (mediaKind === "anime" ? "Anime" : mediaKind === "novel" ? "Novela" : "Serie")),
          img: data.img || "",
          year: data.year ? Number(data.year) : null,
          genres: Array.isArray(data.genres) ? data.genres : [],
          seasons: seasons
        };
        store.saveSeriesDetail(cacheKey, detail);
        return detail;
      });
    });
  }

  function fetchAllApiChannels() {
    return fetchJson("/api/channels?page=1&limit=" + cfg.PAGE_LIMIT).then(function (first) {
      var pages = Number(first && first.pages || 1);
      var all = (first && Array.isArray(first.channels) ? first.channels : []).map(function (c) {
        return normalizeChannel(c, "OpenPlayer TV");
      });
      if (pages <= 1) return all;
      var tasks = [];
      for (var p = 2; p <= pages; p++) {
        tasks.push(fetchJson("/api/channels?page=" + p + "&limit=" + cfg.PAGE_LIMIT));
      }
      return Promise.all(tasks).then(function (rest) {
        rest.forEach(function (res) {
          (res && Array.isArray(res.channels) ? res.channels : []).forEach(function (c) {
            all.push(normalizeChannel(c, "OpenPlayer TV"));
          });
        });
        return all;
      });
    });
  }

  function splitExtinfTitle(line) {
    var inQuotes = false;
    var lastComma = -1;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (c === '"') inQuotes = !inQuotes;
      else if (c === "," && !inQuotes) lastComma = i;
    }
    return lastComma >= 0 ? line.slice(lastComma + 1).trim() : "";
  }

  function parseM3U(text, sourceName, catId) {
    var lines = String(text || "").split(/\r?\n/);
    var channels = [];
    var seenUrls = Object.create(null);
    var currentMeta = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (line.indexOf("#EXTINF:") === 0) {
        var logoMatch = line.match(/tvg-logo="([^"]*)"/i);
        var groupMatch = line.match(/group-title="([^"]*)"/i);
        var nameMatch = line.match(/tvg-name="([^"]*)"/i);
        var rawTitle = splitExtinfTitle(line) || (nameMatch ? nameMatch[1] : "Canal M3U");
        var geoBlocked = /\[Geo-blocked\]/i.test(rawTitle);
        var not247 = /\[Not 24\/7\]/i.test(rawTitle);
        var title = rawTitle.replace(/\s*\[(Geo-blocked|Not 24\/7)\]/gi, "").trim();
        var catRaw = (groupMatch && groupMatch[1] ? groupMatch[1] : (sourceName || "LISTA M3U")).split(";")[0].trim();
        currentMeta = {
          name: title || "Canal M3U",
          img: logoMatch ? logoMatch[1] : "",
          category: catRaw.toUpperCase(),
          geoBlocked: geoBlocked,
          not247: not247,
          isM3U: true
        };
      } else if (line.charAt(0) !== "#" && /^https?:\/\//i.test(line)) {
        if (seenUrls[line]) {
          currentMeta = null;
          continue;
        }
        seenUrls[line] = true;
        var meta = currentMeta || { name: "Canal " + (channels.length + 1), img: "", category: "LISTA M3U", geoBlocked: false, not247: false, isM3U: true };
        var normCh = normalizeChannel({
          id: "m3u-" + (catId || "") + "-" + line,
          name: meta.name,
          img: meta.img,
          category: meta.category,
          categoryId: catId || "",
          categoryName: sourceName || "M3U",
          streamUrl: line,
          isM3U: true
        }, sourceName || "M3U");
        normCh.geoBlocked = !!meta.geoBlocked;
        normCh.not247 = !!meta.not247;
        channels.push(normCh);
        currentMeta = null;
      }
    }

    var isHttpsWithoutProxy = !!(global.location && global.location.protocol === "https:" && !hasLocalProxy());
    if (isHttpsWithoutProxy) {
      var httpsOnly = channels.filter(function (ch) {
        return ch.streamUrl && ch.streamUrl.indexOf("https://") === 0;
      });
      if (httpsOnly.length > 0) {
        channels = httpsOnly;
      }
    }

    channels.sort(function (a, b) {
      var aHttps = a.streamUrl && a.streamUrl.indexOf("https://") === 0 ? 0 : 1;
      var bHttps = b.streamUrl && b.streamUrl.indexOf("https://") === 0 ? 0 : 1;
      if (aHttps !== bHttps) return aHttps - bHttps;
      var aGeo = a.geoBlocked ? 1 : 0;
      var bGeo = b.geoBlocked ? 1 : 0;
      if (aGeo !== bGeo) return aGeo - bGeo;
      var a247 = a.not247 ? 1 : 0;
      var b247 = b.not247 ? 1 : 0;
      if (a247 !== b247) return a247 - b247;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    return channels;
  }

  function fetchM3UFromUrl(url, sourceName) {
    return fetchTextResilient(url, 15000).then(function (txt) {
      return parseM3U(txt, sourceName || url);
    });
  }

  /* --- Progressive Catalog & IPTV State ---------------------------------- */
  var state = {
    movies: [],
    moviesMap: Object.create(null),
    moviesPagesTotal: 413,
    moviesNextPage: 1,
    moviesSyncing: false,
    moviesTurbo: false,
    moviesCurrentYear: [],
    series: [],
    seriesMap: Object.create(null),
    seriesPagesTotal: 56,
    seriesNextPage: 1,
    seriesSyncing: false,
    seriesCurrentYear: [],
    animes: [],
    animesMap: Object.create(null),
    animesPagesTotal: 49,
    animesNextPage: 1,
    animesSyncing: false,
    animesTurbo: false,
    animesCurrentYear: [],
    novels: [],
    novelsMap: Object.create(null),
    novelsPagesTotal: 3,
    novelsNextPage: 1,
    novelsSyncing: false,
    genreTotals: Object.create(null),
    apiChannels: [],
    m3uChannels: [],
    iptvCategories: cfg.STATIC_IPTV_CATEGORIES.slice(),
    iptvByCat: Object.create(null),
    iptvLoadingCat: Object.create(null),
    listeners: []
  };

  function emitSyncEvent(type, payload) {
    state.listeners.forEach(function (cb) {
      try { cb(type, state, payload); } catch (_) {}
    });
  }

  function fetchIptvCategories() {
    return detectLocalServer().then(function (hasLocal) {
      var hasIptvApi = !!(hasLocal && hasLocal.hasIptvApi !== false);
      if (!hasIptvApi) return state.iptvCategories;
      return fetch("/api/iptv/categories", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok && Array.isArray(res.categories)) {
            state.iptvCategories = res.categories;
          }
          return state.iptvCategories;
        })
        .catch(function () { return state.iptvCategories; });
    });
  }

  function fetchIptvCategoryChannels(catId, forceRefresh) {
    if (!forceRefresh && Array.isArray(state.iptvByCat[catId]) && state.iptvByCat[catId].length) {
      return Promise.resolve(state.iptvByCat[catId]);
    }
    if (state.iptvLoadingCat[catId]) return state.iptvLoadingCat[catId];

    var promise = detectLocalServer().then(function (hasLocal) {
      var hasIptvApi = !!(hasLocal && hasLocal.hasIptvApi !== false);
      if (hasIptvApi) {
        var qs = "cat=" + encodeURIComponent(catId) + (forceRefresh ? "&refresh=1" : "");
        return fetch("/api/iptv/channels?" + qs, { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            var list = (res && Array.isArray(res.channels) ? res.channels : []).map(function (c) {
              return normalizeChannel(c, c.categoryName || c.source);
            });
            state.iptvByCat[catId] = list;
            emitSyncEvent("iptv-cat", catId);
            return list;
          });
      }
      if (catId === "featured_hd") {
        var staticFhd = (cfg.STATIC_FEATURED_HD_CHANNELS || []).map(function (c) {
          return normalizeChannel(c, c.categoryName || "Destacados HD");
        });
        state.iptvByCat[catId] = staticFhd;
        emitSyncEvent("iptv-cat", catId);
        return staticFhd;
      }
      var catMeta = cfg.STATIC_IPTV_CATEGORIES.find(function (c) { return c.id === catId; });
      if (!catMeta || !catMeta.url) return [];
      return fetchTextResilient(catMeta.url, 16000).then(function (txt) {
        var list = parseM3U(txt, catMeta.name, catId);
        state.iptvByCat[catId] = list;
        emitSyncEvent("iptv-cat", catId);
        return list;
      });
    }).catch(function () {
      return state.iptvByCat[catId] || [];
    }).finally(function () {
      delete state.iptvLoadingCat[catId];
    });

    state.iptvLoadingCat[catId] = promise;
    return promise;
  }

  function searchAllChannelsRemote(query) {
    var q = String(query || "").trim();
    if (!q) return Promise.resolve([]);
    var localList = getAllChannels();
    var qLower = q.toLowerCase();
    var seen = Object.create(null);
    var combined = [];

    function addMatch(ch) {
      if (!ch) return;
      var key = ch.streamUrl || ch.embed || ch.name;
      if (!key || seen[key]) return;
      seen[key] = true;
      combined.push(ch);
    }

    localList.forEach(function (ch) {
      var hay = (ch.name + " " + ch.category + " " + (ch.categoryName || "")).toLowerCase();
      if (hay.indexOf(qLower) !== -1) addMatch(ch);
    });

    return detectLocalServer().then(function (hasLocal) {
      var hasIptvApi = !!(hasLocal && hasLocal.hasIptvApi !== false);
      if (!hasIptvApi) return combined;
      return fetch("/api/iptv/search?q=" + encodeURIComponent(q) + "&limit=80")
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && Array.isArray(res.channels)) {
            res.channels.forEach(function (c) {
              addMatch(normalizeChannel(c, c.categoryName || c.source));
            });
          }
          return combined;
        })
        .catch(function () { return combined; });
    });
  }

  function mergeMovies(list, prepend, skipPersist) {
    var added = 0;
    var toSave = [];
    list.forEach(function (item) {
      if (!item || !item.id) return;
      var existing = state.moviesMap[item.id];
      if (!existing) {
        state.moviesMap[item.id] = item;
        if (prepend) state.movies.unshift(item);
        else state.movies.push(item);
        if (!skipPersist) toSave.push(item);
        added++;
      } else if (item.genres && item.genres.length) {
        item.genres.forEach(function (g) {
          if (existing.genres.indexOf(g) === -1) existing.genres.push(g);
        });
      }
    });
    if (toSave.length && !skipPersist) store.saveMoviesBatch(toSave);
    return added;
  }

  function mergeSeries(list, prepend, skipPersist) {
    var added = 0;
    var toSave = [];
    list.forEach(function (item) {
      if (!item || !item.id) return;
      if (!state.seriesMap[item.id]) {
        state.seriesMap[item.id] = item;
        if (prepend) state.series.unshift(item);
        else state.series.push(item);
        if (!skipPersist) toSave.push(item);
        added++;
      }
    });
    if (toSave.length && !skipPersist) store.saveSeriesBatch(toSave);
    return added;
  }

  var saveAnimesMetaTimer = null;
  var saveNovelsMetaTimer = null;

  function mergeAnimes(list, prepend, skipPersist) {
    var added = 0;
    list.forEach(function (item) {
      if (!item || !item.id) return;
      if (!state.animesMap[item.id]) {
        state.animesMap[item.id] = item;
        if (prepend) state.animes.unshift(item);
        else state.animes.push(item);
        added++;
      }
    });
    if (added > 0 && !skipPersist) {
      clearTimeout(saveAnimesMetaTimer);
      saveAnimesMetaTimer = setTimeout(function () {
        store.setMeta("cachedAnimes", state.animes.slice(0, 1200));
      }, 1200);
    }
    return added;
  }

  function mergeNovels(list, prepend, skipPersist) {
    var added = 0;
    list.forEach(function (item) {
      if (!item || !item.id) return;
      if (!state.novelsMap[item.id]) {
        state.novelsMap[item.id] = item;
        if (prepend) state.novels.unshift(item);
        else state.novels.push(item);
        added++;
      }
    });
    if (added > 0 && !skipPersist) {
      clearTimeout(saveNovelsMetaTimer);
      saveNovelsMetaTimer = setTimeout(function () {
        store.setMeta("cachedNovels", state.novels.slice(0, 200));
      }, 600);
    }
    return added;
  }

  function getAnimeLiveChannels() {
    var anim = state.iptvByCat.animation || [];
    function filterAnime(list) {
      return (list || []).filter(function (ch) {
        return /anime|hidive|crunchy|toonami|otaku|manga/i.test(ch.name + " " + ch.category);
      });
    }
    if (anim.length) return Promise.resolve(filterAnime(anim));
    return fetchIptvCategoryChannels("animation").then(filterAnime);
  }

  function refreshM3UChannels() {
    var lists = store.getM3ULists().filter(function (l) { return l && l.enabled !== false; });
    var all = [];
    var remotePromises = [];
    lists.forEach(function (l) {
      if (Array.isArray(l.channels) && l.channels.length) {
        l.channels.forEach(function (ch) {
          all.push(normalizeChannel(Object.assign({}, ch, { isM3U: true }), l.name || "M3U"));
        });
      } else if (l.url) {
        remotePromises.push(
          fetchM3UFromUrl(l.url, l.name || "M3U").then(function (parsed) {
            l.channels = parsed;
            parsed.forEach(function (ch) { all.push(ch); });
          }).catch(function () {})
        );
      }
    });
    return Promise.all(remotePromises).then(function () {
      if (remotePromises.length) store.saveM3ULists(store.getM3ULists().map(function (orig) {
        var upd = lists.find(function (x) { return x.id === orig.id; });
        return upd || orig;
      }));
      state.m3uChannels = all;
      emitSyncEvent("channels");
      return all;
    });
  }

  function getAllChannels() {
    var featured = state.iptvByCat.featured_hd || [];
    var seen = Object.create(null);
    var merged = [];
    function pushList(list) {
      if (!Array.isArray(list)) return;
      list.forEach(function (ch) {
        var key = ch.streamUrl || ch.embed || ch.id;
        if (!key || seen[key]) return;
        seen[key] = true;
        merged.push(ch);
      });
    }
    pushList(featured);
    pushList(state.apiChannels);
    pushList(state.m3uChannels);
    Object.keys(state.iptvByCat).forEach(function (cid) {
      if (cid !== "featured_hd") pushList(state.iptvByCat[cid]);
    });
    return merged;
  }

  function runSeriesBackgroundSync() {
    if (state.seriesSyncing || state.seriesNextPage > state.seriesPagesTotal) return;
    state.seriesSyncing = true;
    emitSyncEvent("sync-status");
    var errCount = 0;

    function nextBatch() {
      if (state.seriesNextPage > state.seriesPagesTotal) {
        state.seriesSyncing = false;
        store.setMeta("seriesNextPage", state.seriesNextPage);
        emitSyncEvent("series");
        emitSyncEvent("sync-status");
        return;
      }
      var pageToFetch = state.seriesNextPage;
      fetchSeriesPage(pageToFetch).then(function (r) {
        errCount = 0;
        state.seriesNextPage += 1;
        if (r.pages) state.seriesPagesTotal = r.pages;
        var added = mergeSeries(r.items, false);
        store.setMeta("seriesNextPage", state.seriesNextPage);
        if (added > 0) emitSyncEvent("series");
        setTimeout(nextBatch, 1800);
      }).catch(function (err) {
        var msg = err ? String(err.message || err) : "";
        if (/429|Failed to fetch|NetworkError|cooldown/i.test(msg) && errCount < 3) {
          errCount += 1;
          setTimeout(nextBatch, 25000);
          return;
        }
        state.seriesSyncing = false;
        emitSyncEvent("sync-status");
      });
    }
    nextBatch();
  }

  function boostSeriesSync() {
    if (!state.seriesSyncing && state.seriesNextPage <= state.seriesPagesTotal) {
      runSeriesBackgroundSync();
    }
  }

  function runMoviesBackgroundSync() {
    if (state.moviesSyncing || state.moviesNextPage > state.moviesPagesTotal) return;
    state.moviesSyncing = true;
    emitSyncEvent("sync-status");
    var errCount = 0;

    function nextBatch() {
      if (state.moviesNextPage > state.moviesPagesTotal) {
        state.moviesSyncing = false;
        store.setMeta("moviesNextPage", state.moviesNextPage);
        emitSyncEvent("movies");
        emitSyncEvent("sync-status");
        return;
      }
      var delay = state.moviesTurbo ? 1200 : 1800;
      var pageToFetch = state.moviesNextPage;
      fetchMoviesPage(pageToFetch).then(function (r) {
        errCount = 0;
        state.moviesNextPage += 1;
        if (r.pages) state.moviesPagesTotal = r.pages;
        var added = mergeMovies(r.items, false);
        store.setMeta("moviesNextPage", state.moviesNextPage);
        if (added > 0) emitSyncEvent("movies");
        setTimeout(nextBatch, delay);
      }).catch(function (err) {
        var msg = err ? String(err.message || err) : "";
        if (/429|Failed to fetch|NetworkError|cooldown/i.test(msg) && errCount < 3) {
          errCount += 1;
          state.moviesTurbo = false;
          setTimeout(nextBatch, 25000);
          return;
        }
        state.moviesSyncing = false;
        emitSyncEvent("sync-status");
      });
    }
    nextBatch();
  }

  function warmBackgroundIptvAndGenres() {
    var warmCats = ["movies", "sports", "news", "ve", "latam"];
    var idx = 0;
    function nextCat() {
      if (idx >= warmCats.length) return;
      var cid = warmCats[idx++];
      fetchIptvCategoryChannels(cid).finally(function () {
        setTimeout(nextCat, 900);
      });
    }
    setTimeout(nextCat, 1500);

    // Priority preload of 2026 & 2025 movies and series so new releases appear first
    var recentTasks = [
      { type: "movie", year: cfg.CURRENT_YEAR, page: 3 },
      { type: "movie", year: cfg.CURRENT_YEAR, page: 4 },
      { type: "movie", year: cfg.CURRENT_YEAR - 1, page: 1 },
      { type: "movie", year: cfg.CURRENT_YEAR - 1, page: 2 },
      { type: "tv", year: cfg.CURRENT_YEAR, page: 2 },
      { type: "tv", year: cfg.CURRENT_YEAR - 1, page: 1 }
    ];
    var rIdx = 0;
    function nextRecent() {
      if (rIdx >= recentTasks.length) return;
      var task = recentTasks[rIdx++];
      var req = task.type === "tv"
        ? fetchSeriesPage(task.page, { year: task.year })
        : fetchMoviesPage(task.page, { year: task.year });
      req.then(function (res) {
        if (!res || !res.items.length) return;
        if (task.type === "tv") {
          mergeSeries(res.items, true);
          emitSyncEvent("series");
        } else {
          if (task.year === cfg.CURRENT_YEAR) {
            state.moviesCurrentYear = state.moviesCurrentYear.concat(res.items);
          }
          mergeMovies(res.items, true);
          emitSyncEvent("releases");
        }
      }).catch(function () {}).finally(function () {
        setTimeout(nextRecent, 950);
      });
    }
    setTimeout(nextRecent, 1200);

    var homeGenres = ["accion", "ciencia-ficcion", "comedia", "terror"];
    var gIdx = 0;
    function nextGenre() {
      if (gIdx >= homeGenres.length) return;
      var slug = homeGenres[gIdx++];
      fetchMoviesPage(1, { genre: slug, year: cfg.CURRENT_YEAR }).then(function (res) {
        if (res && res.items.length) {
          mergeMovies(res.items, true);
          emitSyncEvent("genres");
        }
      }).catch(function () {}).finally(function () {
        setTimeout(nextGenre, 1100);
      });
    }
    setTimeout(nextGenre, 2800);
  }

  function fetchCustomVodSource(src) {
    if (!src || !src.url) return Promise.resolve([]);
    return fetchTextResilient(src.url, 14000).then(function (txt) {
      var parsed = JSON.parse(txt);
      var rawItems = Array.isArray(parsed) ? parsed : (Array.isArray(parsed && parsed.items) ? parsed.items : []);
      var addedItems = [];
      rawItems.forEach(function (it, idx) {
        if (!it || !it.name) return;
        var norm = normalizeMovie({
          id: "vod_" + (src.id || "ext") + "_" + (it.id || idx),
          name: it.name,
          img: it.img || it.poster || "",
          year: it.year || null,
          embed: it.embed || it.url || it.streamUrl || "",
          genres: Array.isArray(it.genres) ? it.genres : []
        }, null);
        norm.sourceLabel = src.name || "Fuente Externa";
        addedItems.push(norm);
      });
      if (addedItems.length) {
        mergeMovies(addedItems, true);
        emitSyncEvent("movies");
      }
      return addedItems;
    });
  }

  function refreshAllVodSources() {
    var sources = store.getVodSources().filter(function (s) { return s && s.enabled !== false && s.url; });
    return Promise.all(sources.map(function (s) {
      return fetchCustomVodSource(s).catch(function () { return []; });
    }));
  }

  function boostMoviesSync() {
    state.moviesTurbo = true;
    if (!state.moviesSyncing && state.moviesNextPage <= state.moviesPagesTotal) {
      runMoviesBackgroundSync();
    }
  }

  function runNovelsSync() {
    if (state.novelsSyncing || state.novelsNextPage > state.novelsPagesTotal) return;
    state.novelsSyncing = true;
    emitSyncEvent("sync-status");

    function nextBatch() {
      if (state.novelsNextPage > state.novelsPagesTotal) {
        state.novelsSyncing = false;
        emitSyncEvent("novels");
        emitSyncEvent("sync-status");
        return;
      }
      fetchNovelsPage(state.novelsNextPage).then(function (r) {
        state.novelsNextPage += 1;
        if (r.pages) state.novelsPagesTotal = r.pages;
        var added = mergeNovels(r.items, false);
        if (added > 0) emitSyncEvent("novels");
        setTimeout(nextBatch, 750);
      }).catch(function (err) {
        if (err && /429/.test(err.message)) {
          setTimeout(nextBatch, 18000);
          return;
        }
        state.novelsSyncing = false;
        emitSyncEvent("sync-status");
      });
    }
    nextBatch();
  }

  function runAnimesBackgroundSync() {
    if (state.animesSyncing || state.animesNextPage > state.animesPagesTotal) return;
    state.animesSyncing = true;
    emitSyncEvent("sync-status");
    var errCount = 0;

    function nextBatch() {
      if (state.animesNextPage > state.animesPagesTotal) {
        state.animesSyncing = false;
        store.setMeta("animesNextPage", state.animesNextPage);
        emitSyncEvent("animes");
        emitSyncEvent("sync-status");
        return;
      }
      var delay = state.animesTurbo ? 1200 : 1800;
      fetchAnimePage(state.animesNextPage).then(function (r) {
        errCount = 0;
        state.animesNextPage += 1;
        if (r.pages) state.animesPagesTotal = r.pages;
        var added = mergeAnimes(r.items, false);
        store.setMeta("animesNextPage", state.animesNextPage);
        if (added > 0) emitSyncEvent("animes");
        setTimeout(nextBatch, delay);
      }).catch(function (err) {
        var msg = err ? String(err.message || err) : "";
        if (/429|Failed to fetch|NetworkError|cooldown/i.test(msg) && errCount < 3) {
          errCount += 1;
          state.animesTurbo = false;
          setTimeout(nextBatch, 25000);
          return;
        }
        state.animesSyncing = false;
        emitSyncEvent("sync-status");
      });
    }
    nextBatch();
  }

  function boostAnimesSync() {
    state.animesTurbo = true;
    if (!state.animesSyncing && state.animesNextPage <= state.animesPagesTotal) {
      runAnimesBackgroundSync();
    }
  }

  function refreshCurrentYearReleases() {
    var y = cfg.CURRENT_YEAR;
    return Promise.all([
      fetchMoviesPage(1, { year: y }).catch(function () { return { items: [] }; }),
      fetchMoviesPage(2, { year: y }).catch(function () { return { items: [] }; }),
      fetchSeriesPage(1, { year: y }).catch(function () { return { items: [] }; }),
      fetchMoviesPage(1).catch(function () { return { items: [] }; })
    ]).then(function (res) {
      var mYear = res[0].items.concat(res[1].items);
      if (mYear.length) {
        state.moviesCurrentYear = mYear;
        mergeMovies(mYear, true);
      }
      if (res[2].items.length) {
        state.seriesCurrentYear = res[2].items;
        mergeSeries(res[2].items, true);
      }
      if (res[3].items.length) {
        mergeMovies(res[3].items, true);
      }
      emitSyncEvent("releases");
    });
  }

  var REMOTE_FULL_CATALOG_URL = "https://angeloluna656-tech.github.io/bora-streaming/data/catalog-full.json";

  function expandCompactImg(rawImg, imgBase) {
    var val = String(rawImg || "").trim();
    if (!val) return "";
    if (/^(https?:|data:|\/)/i.test(val)) return val;
    return (imgBase || "https://image.tmdb.org/t/p/w500/") + val;
  }

  function decodeCompactCatalog(seed) {
    if (!seed || typeof seed !== "object") return null;
    if (seed.v !== 2) return seed;

    var imgBase = seed.imgBase || "https://image.tmdb.org/t/p/w500/";
    var gSlugs = Array.isArray(seed.genreSlugs) ? seed.genreSlugs : cfg.GENRES.map(function (g) { return g.slug; });

    var movies = (Array.isArray(seed.m) ? seed.m : []).map(function (row) {
      var gList = [];
      if (Array.isArray(row[4])) {
        row[4].forEach(function (gi) {
          var slug = typeof gi === "number" ? gSlugs[gi] : gi;
          if (slug) gList.push(slug);
        });
      }
      return {
        id: String(row[0]),
        name: String(row[1] || "Sin título"),
        year: row[2] ? Number(row[2]) : null,
        img: expandCompactImg(row[3], imgBase),
        genres: gList
      };
    });

    var series = (Array.isArray(seed.s) ? seed.s : []).map(function (row) {
      return {
        id: String(row[0]),
        name: String(row[1] || "Serie"),
        year: row[2] ? Number(row[2]) : null,
        img: expandCompactImg(row[3], imgBase)
      };
    });

    var animes = (Array.isArray(seed.a) ? seed.a : []).map(function (row) {
      return {
        id: String(row[0]),
        name: String(row[1] || "Anime"),
        year: row[2] ? Number(row[2]) : null,
        img: expandCompactImg(row[3], imgBase)
      };
    });

    var novels = (Array.isArray(seed.n) ? seed.n : []).map(function (row) {
      return {
        id: String(row[0]),
        name: String(row[1] || "Novela"),
        year: row[2] ? Number(row[2]) : null,
        img: expandCompactImg(row[3], imgBase)
      };
    });

    var channels = (Array.isArray(seed.c) ? seed.c : []).map(function (row) {
      return {
        id: String(row[0]),
        name: String(row[1] || "Canal"),
        category: String(row[2] || "GENERAL"),
        img: expandCompactImg(row[3], imgBase),
        embed: String(row[4] || "")
      };
    });

    return {
      v: 2,
      full: !!seed.full,
      generatedAt: seed.generatedAt || "",
      genreTotals: seed.genreTotals || {},
      movies: movies,
      series: series,
      animes: animes,
      novels: novels,
      channels: channels
    };
  }

  function applyCatalogSeedObject(rawSeed, prependNew) {
    var seed = decodeCompactCatalog(rawSeed);
    if (!seed) return false;

    if (seed.genreTotals && typeof seed.genreTotals === "object") {
      Object.keys(seed.genreTotals).forEach(function (slug) {
        state.genreTotals[slug] = Number(seed.genreTotals[slug] || 0);
      });
      emitSyncEvent("genre-totals");
    }

    if (Array.isArray(seed.channels) && seed.channels.length) {
      state.apiChannels = seed.channels.map(function (c) {
        return normalizeChannel(c, "OpenPlayer TV");
      });
      emitSyncEvent("channels");
    }

    if (Array.isArray(seed.movies) && seed.movies.length) {
      var normMovies = seed.movies.map(function (m) { return normalizeMovie(m, null); });
      mergeMovies(normMovies, !!prependNew, true);
      if (!state.moviesCurrentYear.length || prependNew) {
        var recentM = normMovies.filter(function (m) {
          return Number(m.year || 0) >= cfg.CURRENT_YEAR - 1;
        });
        if (recentM.length) state.moviesCurrentYear = recentM;
      }
      var mPages = Math.max(state.moviesPagesTotal, Math.ceil(state.movies.length / cfg.PAGE_LIMIT));
      state.moviesPagesTotal = mPages;
      if (seed.full) {
        state.moviesNextPage = mPages + 1;
        state.moviesSyncing = false;
      } else {
        var seedMoviePages = Math.floor(normMovies.length / cfg.PAGE_LIMIT);
        if (seedMoviePages >= 12 && state.moviesNextPage < 13) state.moviesNextPage = 13;
      }
      emitSyncEvent("movies");
    }

    if (Array.isArray(seed.series) && seed.series.length) {
      var normSeries = seed.series.map(function (s) { return normalizeSeriesSummary(s, "tv"); });
      mergeSeries(normSeries, !!prependNew, true);
      if (!state.seriesCurrentYear.length || prependNew) {
        var recentS = normSeries.filter(function (s) {
          return Number(s.year || 0) >= cfg.CURRENT_YEAR - 1;
        });
        if (recentS.length) state.seriesCurrentYear = recentS;
      }
      var sPages = Math.max(state.seriesPagesTotal, Math.ceil(state.series.length / cfg.PAGE_LIMIT));
      state.seriesPagesTotal = sPages;
      if (seed.full) {
        state.seriesNextPage = sPages + 1;
        state.seriesSyncing = false;
      } else {
        var seedSeriesPages = Math.floor(normSeries.length / cfg.PAGE_LIMIT);
        if (seedSeriesPages >= 12 && state.seriesNextPage < 13) state.seriesNextPage = 13;
      }
      emitSyncEvent("series");
    }

    if (Array.isArray(seed.animes) && seed.animes.length) {
      var normAnimes = seed.animes.map(normalizeAnimeSummary);
      mergeAnimes(normAnimes, !!prependNew, true);
      var aPages = Math.max(state.animesPagesTotal, Math.ceil(state.animes.length / cfg.PAGE_LIMIT));
      state.animesPagesTotal = aPages;
      if (seed.full) {
        state.animesNextPage = aPages + 1;
        state.animesSyncing = false;
      } else {
        var seedAnimePages = Math.floor(normAnimes.length / cfg.PAGE_LIMIT);
        if (seedAnimePages >= 10 && state.animesNextPage < 11) state.animesNextPage = 11;
      }
      emitSyncEvent("animes");
    }

    if (Array.isArray(seed.novels) && seed.novels.length) {
      var normNovels = seed.novels.map(normalizeNovelSummary);
      mergeNovels(normNovels, !!prependNew, true);
      var nPages = Math.max(state.novelsPagesTotal, Math.ceil(state.novels.length / cfg.PAGE_LIMIT));
      state.novelsPagesTotal = nPages;
      if (seed.full) {
        state.novelsNextPage = nPages + 1;
        state.novelsSyncing = false;
      } else {
        state.novelsNextPage = Math.max(state.novelsNextPage, 4);
      }
      emitSyncEvent("novels");
    }

    emitSyncEvent("sync-status");
    return { full: !!seed.full, generatedAt: seed.generatedAt || "" };
  }

  function loadStaticCatalogSeed() {
    return fetch("data/catalog-full.json?v=2.6.0", { cache: "default" })
      .then(function (r) {
        if (!r.ok) throw new Error("no-full");
        return r.json();
      })
      .catch(function () {
        return fetch("data/catalog-seed.json", { cache: "default" }).then(function (r2) {
          if (!r2.ok) throw new Error("no-seed");
          return r2.json();
        });
      })
      .then(function (seed) {
        return applyCatalogSeedObject(seed, false);
      })
      .catch(function () { return false; });
  }

  function syncRemoteFullCatalogForApp() {
    if (isStaticHosted()) return Promise.resolve(false);
    return fetch(REMOTE_FULL_CATALOG_URL, { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("no-remote");
        return r.json();
      })
      .then(function (remoteSeed) {
        if (!remoteSeed || !remoteSeed.full) return false;
        return applyCatalogSeedObject(remoteSeed, true);
      })
      .catch(function () { return false; });
  }

  function initCatalog() {
    detectLocalServer();
    var liveBoot = Promise.all([
      fetchIptvCategories(),
      fetchIptvCategoryChannels("featured_hd"),
      refreshM3UChannels()
    ]).then(function () {
      emitSyncEvent("live-ready");
    });

    return Promise.all([
      liveBoot,
      loadStaticCatalogSeed()
    ]).then(function (bootRes) {
      var seedInfo = bootRes[1];
      var isFull = !!(seedInfo && seedInfo.full);

      if (isFull) {
        emitSyncEvent("hydrated");
        emitSyncEvent("ready");
        emitSyncEvent("sync-status");

        setTimeout(function () {
          refreshAllVodSources();
          syncRemoteFullCatalogForApp();
        }, 4500);

        setTimeout(function () {
          fetchMoviesPage(1, { year: cfg.CURRENT_YEAR }).then(function (res) {
            if (res && res.items && res.items.length) {
              state.moviesCurrentYear = res.items;
              mergeMovies(res.items, true, true);
              emitSyncEvent("releases");
            }
          }).catch(function () {});
        }, 6500);
        return true;
      }

      return Promise.all([
        store.getAllCachedMovies(),
        store.getAllCachedSeries(),
        store.getMeta("moviesNextPage"),
        store.getMeta("seriesNextPage"),
        store.getMeta("cachedAnimes"),
        store.getMeta("cachedNovels"),
        store.getMeta("animesNextPage")
      ]).then(function (cached) {
        if (cached[0].length) mergeMovies(cached[0], false, true);
        if (cached[1].length) mergeSeries(cached[1], false, true);
        if (cached[2] && Number(cached[2]) > state.moviesNextPage) state.moviesNextPage = Number(cached[2]);
        if (cached[3] && Number(cached[3]) > state.seriesNextPage) state.seriesNextPage = Number(cached[3]);
        if (Array.isArray(cached[4]) && cached[4].length) mergeAnimes(cached[4], false, true);
        if (Array.isArray(cached[5]) && cached[5].length) mergeNovels(cached[5], false, true);
        if (cached[6] && Number(cached[6]) > state.animesNextPage) state.animesNextPage = Number(cached[6]);

        emitSyncEvent("hydrated");
        emitSyncEvent("movies");
        emitSyncEvent("series");
        emitSyncEvent("animes");
        emitSyncEvent("novels");
        emitSyncEvent("ready");

        setTimeout(function () {
          if (!state.apiChannels.length) {
            fetchAllApiChannels().then(function (chs) {
              if (chs && chs.length) {
                state.apiChannels = chs;
                emitSyncEvent("channels");
              }
            }).catch(function () {});
          }
          refreshAllVodSources();
          syncRemoteFullCatalogForApp();
        }, 1800);

        setTimeout(function () {
          fetchMoviesPage(1, { year: cfg.CURRENT_YEAR }).then(function (res) {
            if (res && res.items && res.items.length) {
              state.moviesCurrentYear = res.items;
              mergeMovies(res.items, true);
              emitSyncEvent("releases");
            }
          }).catch(function () {});
        }, 3500);

        return true;
      });
    });
  }

  setInterval(function () {
    refreshCurrentYearReleases();
  }, 5 * 60 * 1000);

  global.OpenPlayerAPI = {
    state: state,
    onSync: function (cb) { state.listeners.push(cb); },
    initCatalog: initCatalog,
    detectLocalServer: detectLocalServer,
    hasLocalProxy: hasLocalProxy,
    attachImageWithFallback: attachImageWithFallback,
    makeSvgPoster: makeSvgPoster,
    makeChannelBadgeSvg: makeChannelBadgeSvg,
    fetchJson: fetchJson,
    fetchMoviesPage: fetchMoviesPage,
    fetchMovieDetail: fetchMovieDetail,
    fetchMovieGenresIndex: fetchMovieGenresIndex,
    fetchMediaMetadata: fetchMediaMetadata,
    fetchSeriesPage: fetchSeriesPage,
    fetchAnimePage: fetchAnimePage,
    fetchNovelsPage: fetchNovelsPage,
    fetchSeriesDetail: fetchSeriesDetail,
    fetchEpisodicDetail: function (kind, id) { return fetchSeriesDetail(id, kind); },
    fetchAllApiChannels: fetchAllApiChannels,
    fetchIptvCategories: fetchIptvCategories,
    fetchIptvCategoryChannels: fetchIptvCategoryChannels,
    getAnimeLiveChannels: getAnimeLiveChannels,
    searchAllChannelsRemote: searchAllChannelsRemote,
    parseM3U: parseM3U,
    fetchM3UFromUrl: fetchM3UFromUrl,
    refreshM3UChannels: refreshM3UChannels,
    getAllChannels: getAllChannels,
    boostMoviesSync: boostMoviesSync,
    boostSeriesSync: boostSeriesSync,
    boostAnimesSync: boostAnimesSync,
    refreshCurrentYearReleases: refreshCurrentYearReleases,
    fetchCustomVodSource: fetchCustomVodSource,
    refreshAllVodSources: refreshAllVodSources
  };
})(window);
