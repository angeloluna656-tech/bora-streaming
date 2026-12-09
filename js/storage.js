(function (global) {
  "use strict";

  var KEYS = {
    SETTINGS: "op_settings_v1",
    FAVORITES: "op_favorites_v1",
    HISTORY: "op_history_v1",
    M3U_LISTS: "op_m3u_lists_v1",
    LAST_LIVE: "op_last_live_v1",
    WATCHED_EPS: "op_watched_eps_v1",
    VOD_SOURCES: "op_vod_sources_v1",
    PROFILES: "op_profiles_v1",
    ACTIVE_PROFILE: "op_active_profile_v1",
    DEAD_CHANNELS: "op_dead_channels_v1",
    FAV_CHANNELS: "op_fav_channels_v1"
  };

  var DEFAULT_PROFILES = [
    { id: "main", name: "Principal", color: "#0072d2", isKids: false },
    { id: "mama", name: "Mamá", color: "#db2777", isKids: false },
    { id: "hermanos", name: "Hermanos", color: "#059669", isKids: false },
    { id: "ninos", name: "Niños", color: "#d97706", isKids: true }
  ];

  var DEFAULT_SETTINGS = {
    apiBase: "https://openplayer.sbs",
    corsProxy: "",
    uiLang: "es",
    preferredAudio: "es-419",
    subtitlesEnabled: false,
    subtitleSize: "normal",
    subtitleColor: "white",
    subtitleBg: "outline",
    autoNextEpisode: true,
    aspectMode: "contain",
    lowPowerMode: false,
    prefer1080p: true,
    tmdbApiKey: "",
    hideDeadChannels: false,
    sleepTimerMinutes: 0,
    updateFeedUrl: "https://angeloluna656-tech.github.io/bora-streaming/version.json",
    preferredServer: "auto",
    serverMigratedV41: false,
    serverMigratedV42: false,
    parentalPin: ""
  };

  function safeJsonParse(raw, fallback) {
    try {
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (_) {
      return fallback;
    }
  }

  function safeReadLS(key, fallback) {
    try {
      return safeJsonParse(global.localStorage.getItem(key), fallback);
    } catch (_) {
      return fallback;
    }
  }

  function safeWriteLS(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function getProfiles() {
    var list = safeReadLS(KEYS.PROFILES, null);
    if (!Array.isArray(list) || !list.length) {
      return DEFAULT_PROFILES.slice();
    }
    return list;
  }

  function saveProfiles(list) {
    safeWriteLS(KEYS.PROFILES, Array.isArray(list) && list.length ? list : DEFAULT_PROFILES.slice());
  }

  function getActiveProfileId() {
    var saved = "";
    try { saved = global.localStorage.getItem(KEYS.ACTIVE_PROFILE) || ""; } catch (_) {}
    var profiles = getProfiles();
    var match = profiles.find(function (p) { return p.id === saved; });
    return match ? match.id : profiles[0].id;
  }

  function getActiveProfile() {
    var pid = getActiveProfileId();
    var profiles = getProfiles();
    return profiles.find(function (p) { return p.id === pid; }) || profiles[0];
  }

  function setActiveProfile(id) {
    var profiles = getProfiles();
    var match = profiles.find(function (p) { return p.id === id; });
    var target = match ? match.id : "main";
    try { global.localStorage.setItem(KEYS.ACTIVE_PROFILE, target); } catch (_) {}
    return getActiveProfile();
  }

  function addProfile(name, isKids, color) {
    var clean = String(name || "").trim();
    if (!clean) return getProfiles();
    var profiles = getProfiles();
    var id = "p_" + Date.now().toString(36);
    profiles.push({
      id: id,
      name: clean.slice(0, 24),
      color: color || "#0284c7",
      isKids: !!isKids
    });
    saveProfiles(profiles);
    return profiles;
  }

  function deleteProfile(id) {
    if (!id || id === "main") return getProfiles();
    var profiles = getProfiles().filter(function (p) { return p.id !== id; });
    if (!profiles.length) profiles = DEFAULT_PROFILES.slice();
    saveProfiles(profiles);
    if (getActiveProfileId() === id) setActiveProfile("main");
    return profiles;
  }

  function scopedKey(baseKey) {
    var pid = getActiveProfileId();
    if (!pid || pid === "main") return baseKey;
    return baseKey + "_" + pid;
  }

  function isTvDevice() {
    try {
      if (global.OpenPlayerAndroid && typeof global.OpenPlayerAndroid.isTelevision === "function") {
        if (global.OpenPlayerAndroid.isTelevision()) return true;
      }
      if (global.__OPENPLAYER_IS_TV__ === true) return true;
      var ua = (global.navigator && global.navigator.userAgent) ? global.navigator.userAgent : "";
      if (/Android TV|GoogleTV|BRAVIA|AFT[A-Z]|MIBOX|SmartTV|Tizen|Web0S|WebOS|NetCast|CrKey|Windows NT 6\.1/i.test(ua)) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function getSettings() {
    var saved = safeReadLS(KEYS.SETTINGS, {});
    var merged = Object.assign({}, DEFAULT_SETTINGS, saved);
    if (!saved || typeof saved.lowPowerMode !== "boolean") {
      if (isTvDevice()) merged.lowPowerMode = true;
    }
    if (!merged.serverMigratedV41) {
      if (!merged.preferredServer || merged.preferredServer === "openplayer" || merged.preferredServer === "vidsrc_cc" || merged.preferredServer === "autoembed") {
        merged.preferredServer = "vidlink";
      }
      merged.serverMigratedV41 = true;
      safeWriteLS(KEYS.SETTINGS, merged);
    }
    if (!merged.serverMigratedV42) {
      merged.preferredServer = "auto";
      merged.serverMigratedV42 = true;
      safeWriteLS(KEYS.SETTINGS, merged);
    }
    if (merged.preferredServer === "vidsrc_to" || merged.preferredServer === "openplayer" || merged.preferredServer === "cinemaos") {
      merged.preferredServer = "auto";
      safeWriteLS(KEYS.SETTINGS, merged);
    }
    return merged;
  }

  function updateSettings(patch) {
    var next = Object.assign({}, getSettings(), patch || {});
    safeWriteLS(KEYS.SETTINGS, next);
    return next;
  }

  function getFavorites() {
    var list = safeReadLS(scopedKey(KEYS.FAVORITES), []);
    return Array.isArray(list) ? list : [];
  }

  function favKey(item) {
    if (!item) return "";
    return String(item.kind || "movie") + ":" + String(item.id || item.embed || item.streamUrl || item.name || "");
  }

  function isFavorite(item) {
    var k = favKey(item);
    return getFavorites().some(function (f) { return favKey(f) === k; });
  }

  function toggleFavorite(item) {
    var k = favKey(item);
    if (!k) return { added: false, list: getFavorites() };
    var list = getFavorites();
    var idx = list.findIndex(function (f) { return favKey(f) === k; });
    var added = false;
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.unshift({
        id: item.id || "",
        kind: item.kind || "movie",
        name: item.name || "",
        img: item.img || "",
        year: item.year || null,
        category: item.category || "",
        embed: item.embed || "",
        streamUrl: item.streamUrl || "",
        addedAt: Date.now()
      });
      added = true;
    }
    safeWriteLS(scopedKey(KEYS.FAVORITES), list.slice(0, 300));
    return { added: added, list: list };
  }

  function getWatchHistory() {
    var list = safeReadLS(scopedKey(KEYS.HISTORY), []);
    return Array.isArray(list) ? list : [];
  }

  function saveWatchProgress(entry) {
    if (!entry || !entry.id) return;
    var list = getWatchHistory();
    var key = String(entry.kind || "movie") + ":" + String(entry.id);
    var filtered = list.filter(function (x) {
      return (String(x.kind || "movie") + ":" + String(x.id)) !== key;
    });
    var progress = Number(entry.progress || 0);
    var duration = Number(entry.duration || 0);
    var pct = duration > 0 ? Math.min(100, Math.max(0, Math.round((progress / duration) * 100))) : (entry.percent || 12);
    filtered.unshift({
      id: String(entry.id),
      kind: entry.kind || "movie",
      name: entry.name || "",
      img: entry.img || "",
      year: entry.year || null,
      embed: entry.embed || "",
      season: entry.season || null,
      episode: entry.episode || null,
      episodeName: entry.episodeName || "",
      progress: progress,
      duration: duration,
      percent: pct,
      updatedAt: Date.now()
    });
    safeWriteLS(scopedKey(KEYS.HISTORY), filtered.slice(0, 60));
  }

  function getLastEpisodeForSeries(seriesId, kind) {
    var targetKind = kind || "tv";
    var found = getWatchHistory().find(function (x) {
      var isEp = x.kind === targetKind || x.kind === "tv" || x.kind === "anime" || x.kind === "novel";
      return isEp && String(x.id) === String(seriesId);
    });
    return found || null;
  }

  function removeWatchHistoryItem(kind, id) {
    var key = String(kind || "movie") + ":" + String(id);
    var filtered = getWatchHistory().filter(function (x) {
      return (String(x.kind || "movie") + ":" + String(x.id)) !== key;
    });
    safeWriteLS(scopedKey(KEYS.HISTORY), filtered);
  }

  function getM3ULists() {
    var list = safeReadLS(KEYS.M3U_LISTS, []);
    return Array.isArray(list) ? list : [];
  }

  function saveM3ULists(lists) {
    safeWriteLS(KEYS.M3U_LISTS, Array.isArray(lists) ? lists : []);
  }

  function getLastLiveChannel() {
    return safeReadLS(scopedKey(KEYS.LAST_LIVE), null);
  }

  function setLastLiveChannel(ch) {
    if (!ch || (!ch.streamUrl && !ch.embed)) return;
    safeWriteLS(scopedKey(KEYS.LAST_LIVE), {
      id: ch.id || "",
      name: ch.name || "",
      category: ch.category || "",
      categoryId: ch.categoryId || "",
      img: ch.img || "",
      streamUrl: ch.streamUrl || "",
      embed: ch.embed || "",
      source: ch.source || ""
    });
  }

  function getWatchedEpisodesMap() {
    var obj = safeReadLS(scopedKey(KEYS.WATCHED_EPS), {});
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  }

  function epWatchKey(seriesId, season, episode) {
    return String(seriesId) + ":S" + Number(season || 1) + "E" + Number(episode || 1);
  }

  function markEpisodeWatched(seriesId, season, episode) {
    if (!seriesId) return;
    var map = getWatchedEpisodesMap();
    map[epWatchKey(seriesId, season, episode)] = Date.now();
    var keys = Object.keys(map);
    if (keys.length > 800) {
      keys.sort(function (a, b) { return map[b] - map[a]; });
      var trimmed = {};
      keys.slice(0, 600).forEach(function (k) { trimmed[k] = map[k]; });
      map = trimmed;
    }
    safeWriteLS(scopedKey(KEYS.WATCHED_EPS), map);
  }

  function isEpisodeWatched(seriesId, season, episode) {
    var map = getWatchedEpisodesMap();
    return !!map[epWatchKey(seriesId, season, episode)];
  }

  function channelDeadKey(ch) {
    if (!ch) return "";
    return String(ch.streamUrl || ch.embed || ch.id || "");
  }

  function getDeadChannelsMap() {
    var obj = safeReadLS(KEYS.DEAD_CHANNELS, {});
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  }

  function markChannelDead(ch) {
    var k = channelDeadKey(ch);
    if (!k) return;
    var map = getDeadChannelsMap();
    map[k] = Date.now();
    var keys = Object.keys(map);
    if (keys.length > 500) {
      keys.sort(function (a, b) { return map[b] - map[a]; });
      var next = {};
      keys.slice(0, 350).forEach(function (x) { next[x] = map[x]; });
      map = next;
    }
    safeWriteLS(KEYS.DEAD_CHANNELS, map);
  }

  function markChannelAlive(ch) {
    var k = channelDeadKey(ch);
    if (!k) return;
    var map = getDeadChannelsMap();
    if (map[k]) {
      delete map[k];
      safeWriteLS(KEYS.DEAD_CHANNELS, map);
    }
  }

  function isChannelDead(ch) {
    var k = channelDeadKey(ch);
    if (!k) return false;
    var map = getDeadChannelsMap();
    var ts = Number(map[k] || 0);
    if (!ts) return false;
    return (Date.now() - ts) < 24 * 3600 * 1000;
  }

  function clearDeadChannels() {
    safeWriteLS(KEYS.DEAD_CHANNELS, {});
  }

  function getVodSources() {
    var list = safeReadLS(KEYS.VOD_SOURCES, []);
    return Array.isArray(list) ? list : [];
  }

  function saveVodSources(list) {
    safeWriteLS(KEYS.VOD_SOURCES, Array.isArray(list) ? list : []);
  }

  function channelFavKey(ch) {
    if (!ch) return "";
    return String(ch.streamUrl || ch.embed || ch.id || ch.name || "").trim();
  }

  function getFavoriteChannels() {
    var list = safeReadLS(scopedKey(KEYS.FAV_CHANNELS), []);
    return Array.isArray(list) ? list : [];
  }

  function isFavoriteChannel(ch) {
    var k = channelFavKey(ch);
    if (!k) return false;
    return getFavoriteChannels().some(function (c) { return channelFavKey(c) === k; });
  }

  function toggleFavoriteChannel(ch) {
    var k = channelFavKey(ch);
    if (!k) return { added: false, list: getFavoriteChannels() };
    var list = getFavoriteChannels();
    var idx = list.findIndex(function (c) { return channelFavKey(c) === k; });
    var added = false;
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.unshift({
        id: ch.id || ("favch_" + Date.now()),
        kind: "channel",
        name: ch.name || "Canal TV",
        category: ch.category || "TV",
        categoryName: ch.categoryName || "Favoritos TV",
        img: ch.img || "",
        streamUrl: ch.streamUrl || "",
        embed: ch.embed || "",
        source: ch.source || "Favoritos TV"
      });
      added = true;
    }
    safeWriteLS(scopedKey(KEYS.FAV_CHANNELS), list.slice(0, 120));
    return { added: added, list: list };
  }

  function exportSyncCode() {
    var payload = {
      v: 1,
      ts: Date.now(),
      profileId: getActiveProfileId(),
      favs: getFavorites().slice(0, 100),
      history: getWatchHistory().slice(0, 40),
      favChannels: getFavoriteChannels().slice(0, 80),
      watched: getWatchedEpisodesMap()
    };
    var json = JSON.stringify(payload);
    try {
      return "BORA1:" + global.btoa(unescape(encodeURIComponent(json)));
    } catch (_) {
      return "BORA1:" + json;
    }
  }

  function importSyncCode(rawCode) {
    var txt = String(rawCode || "").trim();
    if (!txt) return { ok: false, error: "Código vacío" };
    if (txt.indexOf("BORA1:") === 0) txt = txt.slice(6);
    var parsed = null;
    try {
      var decoded = txt.charAt(0) === "{" ? txt : decodeURIComponent(escape(global.atob(txt)));
      parsed = JSON.parse(decoded);
    } catch (_) {
      return { ok: false, error: "Código inválido o incompleto" };
    }
    if (!parsed || typeof parsed !== "object") {
      return { ok: false, error: "Formato no compatible" };
    }
    if (Array.isArray(parsed.favs)) safeWriteLS(scopedKey(KEYS.FAVORITES), parsed.favs.slice(0, 300));
    if (Array.isArray(parsed.history)) safeWriteLS(scopedKey(KEYS.HISTORY), parsed.history.slice(0, 60));
    if (Array.isArray(parsed.favChannels)) safeWriteLS(scopedKey(KEYS.FAV_CHANNELS), parsed.favChannels.slice(0, 120));
    if (parsed.watched && typeof parsed.watched === "object") safeWriteLS(scopedKey(KEYS.WATCHED_EPS), parsed.watched);
    return {
      ok: true,
      favsCount: Array.isArray(parsed.favs) ? parsed.favs.length : 0,
      historyCount: Array.isArray(parsed.history) ? parsed.history.length : 0,
      channelsCount: Array.isArray(parsed.favChannels) ? parsed.favChannels.length : 0
    };
  }

  /* --- IndexedDB Catalog Cache ------------------------------------------- */
  var DB_NAME = "OpenPlayerCatalogDB";
  var DB_VERSION = 1;
  var dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    if (!global.indexedDB) {
      return Promise.resolve(null);
    }
    dbPromise = new Promise(function (resolve) {
      var settled = false;
      function finish(val) {
        if (settled) return;
        settled = true;
        resolve(val);
      }
      var guard = setTimeout(function () { finish(null); }, 1500);
      try {
        var req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains("movies")) db.createObjectStore("movies", { keyPath: "id" });
          if (!db.objectStoreNames.contains("series")) db.createObjectStore("series", { keyPath: "id" });
          if (!db.objectStoreNames.contains("seriesDetails")) db.createObjectStore("seriesDetails", { keyPath: "id" });
          if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
        };
        req.onsuccess = function () { clearTimeout(guard); finish(req.result); };
        req.onerror = function () { clearTimeout(guard); finish(null); };
        req.onblocked = function () { clearTimeout(guard); finish(null); };
      } catch (_) {
        clearTimeout(guard);
        finish(null);
      }
    });
    return dbPromise;
  }

  function putBatch(storeName, items) {
    if (!items || !items.length) return Promise.resolve();
    return openDb().then(function (db) {
      if (!db) return;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readwrite");
          var store = tx.objectStore(storeName);
          items.forEach(function (item) {
            if (item && item.id != null) {
              store.put(item);
            }
          });
          tx.oncomplete = function () { resolve(); };
          tx.onerror = function () { resolve(); };
        } catch (_) {
          resolve();
        }
      });
    });
  }

  function getAllFromStore(storeName) {
    return openDb().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readonly");
          var req = tx.objectStore(storeName).getAll();
          req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
          req.onerror = function () { resolve([]); };
        } catch (_) {
          resolve([]);
        }
      });
    });
  }

  function getOneFromStore(storeName, key) {
    return openDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readonly");
          var req = tx.objectStore(storeName).get(String(key));
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (_) {
          resolve(null);
        }
      });
    });
  }

  function clearCatalogCache() {
    safeWriteLS("op_media_meta_v1", {});
    return openDb().then(function (db) {
      if (!db) return;
      return new Promise(function (resolve) {
        try {
          var names = ["movies", "series", "seriesDetails", "meta"];
          var tx = db.transaction(names, "readwrite");
          names.forEach(function (n) { tx.objectStore(n).clear(); });
          tx.oncomplete = function () { resolve(); };
          tx.onerror = function () { resolve(); };
        } catch (_) {
          resolve();
        }
      });
    });
  }

  function getMediaMeta(kind, id) {
    var k = String(kind || "movie") + ":" + String(id);
    var map = safeReadLS("op_media_meta_v1", {});
    var row = map && typeof map === "object" ? map[k] : null;
    if (!row || !row.data || Date.now() - (row.cachedAt || 0) > 7 * 24 * 3600 * 1000) {
      return Promise.resolve(null);
    }
    return Promise.resolve(row.data);
  }

  function saveMediaMeta(kind, id, data) {
    var k = String(kind || "movie") + ":" + String(id);
    var map = safeReadLS("op_media_meta_v1", {});
    if (!map || typeof map !== "object" || Array.isArray(map)) map = {};
    map[k] = { data: data, cachedAt: Date.now() };
    var keys = Object.keys(map);
    if (keys.length > 120) {
      keys.sort(function (a, b) { return (map[b].cachedAt || 0) - (map[a].cachedAt || 0); });
      var trimmed = {};
      keys.slice(0, 90).forEach(function (key) { trimmed[key] = map[key]; });
      map = trimmed;
    }
    safeWriteLS("op_media_meta_v1", map);
    return Promise.resolve();
  }

  global.OpenPlayerStorage = {
    isTvDevice: isTvDevice,
    getSettings: getSettings,
    updateSettings: updateSettings,
    getProfiles: getProfiles,
    saveProfiles: saveProfiles,
    getActiveProfile: getActiveProfile,
    getActiveProfileId: getActiveProfileId,
    setActiveProfile: setActiveProfile,
    addProfile: addProfile,
    deleteProfile: deleteProfile,
    getFavorites: getFavorites,
    isFavorite: isFavorite,
    toggleFavorite: toggleFavorite,
    getWatchHistory: getWatchHistory,
    saveWatchProgress: saveWatchProgress,
    getLastEpisodeForSeries: getLastEpisodeForSeries,
    removeWatchHistoryItem: removeWatchHistoryItem,
    getM3ULists: getM3ULists,
    saveM3ULists: saveM3ULists,
    getLastLiveChannel: getLastLiveChannel,
    setLastLiveChannel: setLastLiveChannel,
    markEpisodeWatched: markEpisodeWatched,
    isEpisodeWatched: isEpisodeWatched,
    markChannelDead: markChannelDead,
    markChannelAlive: markChannelAlive,
    isChannelDead: isChannelDead,
    clearDeadChannels: clearDeadChannels,
    getVodSources: getVodSources,
    saveVodSources: saveVodSources,
    getFavoriteChannels: getFavoriteChannels,
    isFavoriteChannel: isFavoriteChannel,
    toggleFavoriteChannel: toggleFavoriteChannel,
    exportSyncCode: exportSyncCode,
    importSyncCode: importSyncCode,
    getMediaMeta: getMediaMeta,
    saveMediaMeta: saveMediaMeta,
    saveMoviesBatch: function (items) { return putBatch("movies", items); },
    getAllCachedMovies: function () { return getAllFromStore("movies"); },
    saveSeriesBatch: function (items) { return putBatch("series", items); },
    getAllCachedSeries: function () { return getAllFromStore("series"); },
    saveSeriesDetail: function (id, detail) {
      return putBatch("seriesDetails", [Object.assign({}, detail, { id: String(id), cachedAt: Date.now() })]);
    },
    getSeriesDetail: function (id) { return getOneFromStore("seriesDetails", String(id)); },
    getMeta: function (key) {
      return getOneFromStore("meta", key).then(function (row) { return row ? row.value : null; });
    },
    setMeta: function (key, value) {
      return openDb().then(function (db) {
        if (!db) return;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction("meta", "readwrite");
            tx.objectStore("meta").put({ key: String(key), value: value });
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
          } catch (_) {
            resolve();
          }
        });
      });
    },
    clearCatalogCache: clearCatalogCache
  };
})(window);
