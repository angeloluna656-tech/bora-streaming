(function (global) {
  "use strict";

  var CURRENT_YEAR = new Date().getFullYear();

  var GENRES = [
    { slug: "accion", labelEs: "Acción", labelEn: "Action" },
    { slug: "aventura", labelEs: "Aventura", labelEn: "Adventure" },
    { slug: "animacion", labelEs: "Animación", labelEn: "Animation" },
    { slug: "comedia", labelEs: "Comedia", labelEn: "Comedy" },
    { slug: "ciencia-ficcion", labelEs: "Ciencia Ficción", labelEn: "Sci-Fi" },
    { slug: "terror", labelEs: "Terror", labelEn: "Horror" },
    { slug: "suspense", labelEs: "Suspense", labelEn: "Thriller" },
    { slug: "drama", labelEs: "Drama", labelEn: "Drama" },
    { slug: "familia", labelEs: "Familia", labelEn: "Family" },
    { slug: "fantasia", labelEs: "Fantasía", labelEn: "Fantasy" },
    { slug: "crimen", labelEs: "Crimen", labelEn: "Crime" },
    { slug: "misterio", labelEs: "Misterio", labelEn: "Mystery" },
    { slug: "romance", labelEs: "Romance", labelEn: "Romance" },
    { slug: "documental", labelEs: "Documental", labelEn: "Documentary" },
    { slug: "historia", labelEs: "Historia", labelEn: "History" },
    { slug: "belica", labelEs: "Bélica", labelEn: "War" },
    { slug: "musica", labelEs: "Música", labelEn: "Music" },
    { slug: "western", labelEs: "Western", labelEn: "Western" },
    { slug: "pelicula-de-tv", labelEs: "Película de TV", labelEn: "TV Movie" }
  ];

  var GENRE_LABELS = {};
  GENRES.forEach(function (g) { GENRE_LABELS[g.slug] = g.labelEs; });

  var STATIC_IPTV_CATEGORIES = [
    { id: "featured_hd", name: "Destacados HD (Inicio Rápido)", group: "featured" },
    { id: "movies", name: "Cine y Películas 24/7", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/movies.m3u" },
    { id: "series", name: "Series y Maratones 24/7", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/series.m3u" },
    { id: "sports", name: "Deportes Internacionales", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/sports.m3u" },
    { id: "news", name: "Noticias Internacionales", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/news.m3u" },
    { id: "animation", name: "Animación y Caricaturas 24/7", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/animation.m3u" },
    { id: "documentary", name: "Documentales", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/documentary.m3u" },
    { id: "music", name: "Música y Conciertos", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/music.m3u" },
    { id: "entertainment", name: "Entretenimiento y Variedades", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/entertainment.m3u" },
    { id: "kids", name: "Infantil y Niños", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/kids.m3u" },
    { id: "comedy", name: "Comedia y Humor 24/7", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/comedy.m3u" },
    { id: "classic", name: "Cine y TV Clásicos", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/classic.m3u" },
    { id: "family", name: "Familia (Todo Público)", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/family.m3u" },
    { id: "cooking", name: "Cocina y Gastronomía", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/cooking.m3u" },
    { id: "culture", name: "Cultura y Arte", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/culture.m3u" },
    { id: "lifestyle", name: "Estilo de Vida y Hogar", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/lifestyle.m3u" },
    { id: "travel", name: "Viajes y Turismo", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/travel.m3u" },
    { id: "education", name: "Educación", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/education.m3u" },
    { id: "religious", name: "Religiosos", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/religious.m3u" },
    { id: "general", name: "TV General (Mundo)", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/general.m3u" },
    { id: "outdoor", name: "Naturaleza y Aire Libre", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/outdoor.m3u" },
    { id: "auto", name: "Autos y Motor", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/auto.m3u" },
    { id: "science", name: "Ciencia y Tecnología", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/science.m3u" },
    { id: "weather", name: "Clima y Tiempo", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/weather.m3u" },
    { id: "relax", name: "Relajación y Paisajes", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/relax.m3u" },
    { id: "business", name: "Negocios y Finanzas", group: "thematic", url: "https://iptv-org.github.io/iptv/categories/business.m3u" },
    { id: "latam", name: "Latinoamérica (Español)", group: "latam", url: "https://iptv-org.github.io/iptv/languages/spa.m3u" },
    { id: "ve", name: "Venezuela · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/ve.m3u" },
    { id: "co", name: "Colombia · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/co.m3u" },
    { id: "mx", name: "México · TV Abierta y Cable", group: "latam", url: "https://iptv-org.github.io/iptv/countries/mx.m3u" },
    { id: "es", name: "España · TDT y Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/es.m3u" },
    { id: "ar", name: "Argentina · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/ar.m3u" },
    { id: "cl", name: "Chile · Televisión Nacional", group: "latam", url: "https://iptv-org.github.io/iptv/countries/cl.m3u" },
    { id: "pe", name: "Perú · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/pe.m3u" },
    { id: "uy", name: "Uruguay · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/uy.m3u" },
    { id: "ec", name: "Ecuador · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/ec.m3u" },
    { id: "bo", name: "Bolivia · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/bo.m3u" },
    { id: "py", name: "Paraguay · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/py.m3u" },
    { id: "cr", name: "Costa Rica · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/cr.m3u" },
    { id: "pa", name: "Panamá · Nacionales", group: "latam", url: "https://iptv-org.github.io/iptv/countries/pa.m3u" },
    { id: "do", name: "República Dominicana", group: "latam", url: "https://iptv-org.github.io/iptv/countries/do.m3u" },
    { id: "pr", name: "Puerto Rico", group: "latam", url: "https://iptv-org.github.io/iptv/countries/pr.m3u" },
    { id: "gt", name: "Guatemala", group: "latam", url: "https://iptv-org.github.io/iptv/countries/gt.m3u" },
    { id: "hn", name: "Honduras", group: "latam", url: "https://iptv-org.github.io/iptv/countries/hn.m3u" },
    { id: "sv", name: "El Salvador", group: "latam", url: "https://iptv-org.github.io/iptv/countries/sv.m3u" },
    { id: "ni", name: "Nicaragua", group: "latam", url: "https://iptv-org.github.io/iptv/countries/ni.m3u" },
    { id: "us", name: "Estados Unidos", group: "intl", url: "https://iptv-org.github.io/iptv/countries/us.m3u" },
    { id: "br", name: "Brasil", group: "intl", url: "https://iptv-org.github.io/iptv/countries/br.m3u" },
    { id: "it", name: "Italia", group: "intl", url: "https://iptv-org.github.io/iptv/countries/it.m3u" },
    { id: "fr", name: "Francia", group: "intl", url: "https://iptv-org.github.io/iptv/countries/fr.m3u" },
    { id: "uk", name: "Reino Unido", group: "intl", url: "https://iptv-org.github.io/iptv/countries/uk.m3u" }
  ];

  var I18N = {
    es: {
      appName: "Bora Streaming",
      navHome: "Inicio",
      navMovies: "Películas",
      navSeries: "Series",
      navAnime: "Anime",
      navNovels: "Novelas",
      navLive: "TV en Vivo",
      navSearch: "Buscar",
      navMyList: "Mi Lista",
      navSettings: "Ajustes",
      loadingCatalog: "Cargando catálogo cinematográfico...",
      syncingCount: "Indexado: {movies} películas · {series} series",
      syncComplete: "Catálogo completo: {movies} películas · {series} series",
      playNow: "Reproducir",
      moreInfo: "Más información",
      addMyList: "+ Mi Lista",
      inMyList: "En Mi Lista",
      continueWatching: "Seguir viendo",
      mostPopular: "Top 10 Hoy en Bora Streaming",
      releasesYear: "Estrenos {year}",
      featuredSeries: "Series Destacadas",
      featuredAnime: "Anime Destacado",
      featuredNovels: "Novelas Completas",
      viewAll: "Ver todo",
      all: "Todas",
      sortDefault: "Destacados",
      sortNewest: "Año más reciente",
      sortAlpha: "A - Z",
      moviesTitle: "Películas & Categorías",
      moviesSub: "Explora el catálogo completo con carga continua y vista previa instantánea",
      seriesTitle: "Series & Temporadas",
      seriesSub: "Catálogo completo de series con temporadas, episodios y avance automático",
      animeTitle: "Anime · Catálogo Completo",
      animeSub: "976 series de anime con temporadas, capítulos, sinopsis y puntaje IMDb",
      novelsTitle: "Novelas Completas",
      novelsSub: "Novelas completas por episodios con historial Seguir viendo",
      liveTitle: "TV en Vivo",
      liveCategories: "Categorías",
      liveChannels: "Canales",
      liveAddM3U: "+ Listas M3U",
      liveSelectPrompt: "Cargando señal en vivo...",
      liveFullscreen: "Pantalla Completa",
      liveReload: "Recargar Señal",
      liveMute: "Silenciar",
      liveUnmute: "Activar Sonido",
      homeLiveTitle: "TV en Vivo · Reproducción Instantánea",
      unmuteSound: "Activar Sonido",
      allChannels: "Todos los Canales (50+ categorías)",
      searchExpandAll: "Expandir todos",
      searchCollapse: "Contraer",
      popularSearches: "Tendencias y Búsquedas Populares",
      channelCategories: "Explorar por Categoría",
      liveNow: "EN VIVO",
      searchPlaceholder: "Buscar canal, película, serie, género o año...",
      searchKeyboard: "Teclado TV",
      searchTabAll: "Todo",
      searchTabMovies: "Películas",
      searchTabSeries: "Series",
      searchTabAnime: "Anime",
      searchTabNovels: "Novelas",
      searchTabLive: "TV en Vivo",
      myListTitle: "Mi Lista & Seguir Viendo",
      settingsTitle: "Ajustes y Diagnóstico",
      seasons: "Temporadas",
      episodes: "Episodios",
      nextEpisode: "Siguiente Episodio",
      prevEpisode: "Anterior",
      upNext: "A continuación",
      playEpisodeNow: "Reproducir ahora",
      cancel: "Cancelar",
      audioAndSubs: "Idioma y Subtítulos",
      subtitlesOff: "Desactivar subtítulos (OFF)",
      subtitlesOn: "Subtítulos activos (ON)",
      channelGuide: "Guía TV",
      close: "Cerrar",
      back: "Volver",
      movie: "Película",
      series: "Serie",
      anime: "Anime",
      novel: "Novela",
      channel: "En Vivo"
    },
    en: {
      appName: "Bora Streaming",
      navHome: "Home",
      navMovies: "Movies",
      navSeries: "Series",
      navAnime: "Anime",
      navNovels: "Novels",
      navLive: "Live TV",
      navSearch: "Search",
      navMyList: "My List",
      navSettings: "Settings",
      loadingCatalog: "Loading cinematic catalog...",
      syncingCount: "Indexed: {movies} movies · {series} series",
      syncComplete: "Full catalog: {movies} movies · {series} series",
      playNow: "Play",
      moreInfo: "More info",
      addMyList: "+ My List",
      inMyList: "In My List",
      continueWatching: "Continue Watching",
      mostPopular: "Top 10 Today on Bora Streaming",
      releasesYear: "New in {year}",
      featuredSeries: "Featured Series",
      featuredAnime: "Featured Anime",
      featuredNovels: "Complete Telenovelas",
      viewAll: "View all",
      all: "All",
      sortDefault: "Featured",
      sortNewest: "Newest year",
      sortAlpha: "A - Z",
      moviesTitle: "Movies & Categories",
      moviesSub: "Browse the full catalog with infinite scroll and instant preview",
      seriesTitle: "Series & Seasons",
      seriesSub: "Complete series catalog with seasons, episodes and auto-next",
      animeTitle: "Anime · Full Catalog",
      animeSub: "976 anime series with seasons, episodes, synopsis and IMDb scores",
      novelsTitle: "Complete Telenovelas",
      novelsSub: "Complete telenovelas by episode with Continue Watching",
      liveTitle: "Live TV",
      liveCategories: "Categories",
      liveChannels: "Channels",
      liveAddM3U: "+ M3U Lists",
      liveSelectPrompt: "Loading live stream...",
      liveFullscreen: "Fullscreen",
      liveReload: "Reload Stream",
      liveMute: "Mute",
      liveUnmute: "Unmute Sound",
      homeLiveTitle: "Live TV · Instant Playback",
      unmuteSound: "Unmute Sound",
      allChannels: "All Channels (50+ categories)",
      searchExpandAll: "Expand all",
      searchCollapse: "Collapse",
      popularSearches: "Trending & Popular Searches",
      channelCategories: "Browse by Category",
      liveNow: "LIVE",
      searchPlaceholder: "Search channel, movie, series, genre or year...",
      searchKeyboard: "TV Keyboard",
      searchTabAll: "All",
      searchTabMovies: "Movies",
      searchTabSeries: "Series",
      searchTabAnime: "Anime",
      searchTabNovels: "Novels",
      searchTabLive: "Live TV",
      myListTitle: "My List & Continue Watching",
      settingsTitle: "Settings & Diagnostics",
      seasons: "Seasons",
      episodes: "Episodes",
      nextEpisode: "Next Episode",
      prevEpisode: "Previous",
      upNext: "Up Next",
      playEpisodeNow: "Play now",
      cancel: "Cancel",
      audioAndSubs: "Audio & Subtitles",
      subtitlesOff: "Disable subtitles (OFF)",
      subtitlesOn: "Subtitles enabled (ON)",
      channelGuide: "TV Guide",
      close: "Close",
      back: "Back",
      movie: "Movie",
      series: "Series",
      anime: "Anime",
      novel: "Novel",
      channel: "Live"
    }
  };

  function svg(paths, viewBox) {
    return '<svg viewBox="' + (viewBox || "0 0 24 24") + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + "</svg>";
  }

  var ICONS = {
    brand: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4.5v15l13-7.5-13-7.5z"/><circle cx="19" cy="6" r="2.2"/></svg>',
    home: svg('<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>'),
    movies: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M17 9h4M3 15h4M17 15h4"/>'),
    series: svg('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 3l-4 4-4-4"/>'),
    anime: svg('<polygon points="12 2 14.9 8.6 22 9.3 16.6 14 18.2 21 12 17.3 5.8 21 7.4 14 2 9.3 9.1 8.6 12 2"/>'),
    novels: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M12 11.5s-2.5-1.6-2.5-3.2A1.6 1.6 0 0 1 11 6.7c.5 0 .8.2 1 .6.2-.4.5-.6 1-.6a1.6 1.6 0 0 1 1.5 1.6c0 1.6-2.5 3.2-2.5 3.2z"/>'),
    live: svg('<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M16.2 7.7c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9c3.9 3.9 3.9 10.3 0 14.2"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>'),
    heart: svg('<path d="M12 20.5s-7-4.5-9-8.7C1.5 8.5 3.8 5 7.2 5c2 0 3.6 1 4.8 2.6C13.2 6 14.8 5 16.8 5 20.2 5 22.5 8.5 21 11.8c-2 4.2-9 8.7-9 8.7z"/>'),
    settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4.5v15l13-7.5-13-7.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
    next: svg('<path d="M5 5l9 7-9 7V5z"/><path d="M19 5v14"/>'),
    prev: svg('<path d="M19 5l-9 7 9 7V5z"/><path d="M5 5v14"/>'),
    audio: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/>'),
    mute: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'),
    subtitles: svg('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M7 13h4M13 13h4M7 10h2M11 10h6"/>'),
    guide: svg('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>'),
    fullscreen: svg('<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>'),
    refresh: svg('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>'),
    plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    trash: svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>'),
    keyboard: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h12"/>'),
    check: svg('<polyline points="20 6 9 17 4 12"/>'),
    close: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    flame: svg('<path d="M12 2c1 4-2 6-2 9a4 4 0 0 0 8 0c0-3-2-5-2-7 2 1 5 4 5 8a9 9 0 1 1-18 0c0-4 3-7 9-10z"/>'),
    sparkles: svg('<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>'),
    chevronLeft: svg('<polyline points="15 18 9 12 15 6"/>'),
    chevronRight: svg('<polyline points="9 18 15 12 9 6"/>'),
    back: svg('<polyline points="15 18 9 12 15 6"/>'),
    aspect: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h3v3M17 15h-3v-3"/>'),
    episodes: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 20h10"/>'),
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    mic: svg('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="8" y1="21" x2="16" y2="21"/>'),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>'),
    timer: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/>'),
    grid: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>')
  };

  var DEMO_HLS_STREAM = {
    id: "demo-hls-mux",
    kind: "channel",
    name: "Stream Demo HD (HLS Multi-Audio/CC)",
    category: "DEMO",
    img: "",
    streamUrl: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
  };

  var STATIC_FEATURED_HD_CHANNELS = [
    { id: "fhd_amc_es", name: "AMC en Español", img: "https://i.imgur.com/L1h6W5Q.png", category: "CINE Y SERIES", categoryName: "Destacados HD", streamUrl: "https://amc-amcespanol-1-us.vizio.wurl.tv/playlist.m3u8", source: "Destacados HD" },
    { id: "fhd_24h_rtve", name: "24 Horas RTVE", img: "https://i.ibb.co/21sXZ3GT/24h.png", category: "NOTICIAS", categoryName: "Destacados HD", streamUrl: "https://rtvelivestream.rtve.es/rtvesec/24h/24h_main_dvr.m3u8", source: "Destacados HD" },
    { id: "fhd_adn40", name: "ADN 40 Noticias", img: "https://i.imgur.com/Og17U9N.png", category: "NOTICIAS", categoryName: "Destacados HD", streamUrl: "https://mdstrm.com/live-stream-playlist/60b578b060947317de7b57ac.m3u8", source: "Destacados HD" },
    { id: "fhd_13c", name: "13C Cultura HD", img: "https://i.imgur.com/Zfe2f5j.png", category: "CULTURA", categoryName: "Destacados HD", streamUrl: "https://origin.dpsgo.com/ssai/event/GI-9cp_bT8KcerLpZwkuhw/master.m3u8", source: "Destacados HD" },
    { id: "fhd_13_humor", name: "13 Humor HD", img: "https://i.imgur.com/KvMuTzN.png", category: "COMEDIA", categoryName: "Destacados HD", streamUrl: "https://origin.dpsgo.com/ssai/event/cKWySXKgSK-SzlJmESkOWw/master.m3u8", source: "Destacados HD" },
    { id: "fhd_13_kids", name: "13 Kids HD", img: "https://i.imgur.com/8WJUbSD.png", category: "INFANTIL", categoryName: "Destacados HD", streamUrl: "https://origin.dpsgo.com/ssai/event/LhHrVtyeQkKZ-Ye_xEU75g/master.m3u8", source: "Destacados HD" },
    { id: "fhd_13_realities", name: "13 Realities HD", img: "https://i.imgur.com/m0SuwMU.png", category: "ENTRETENIMIENTO", categoryName: "Destacados HD", streamUrl: "https://origin.dpsgo.com/ssai/event/g7_JOM0ORki9SR5RKHe-Kw/master.m3u8", source: "Destacados HD" },
    { id: "fhd_13_festival", name: "13 Festival Música", img: "https://i.imgur.com/Ymk6j5o.png", category: "MÚSICA", categoryName: "Destacados HD", streamUrl: "https://origin.dpsgo.com/ssai/event/Nftd0fM2SXasfDlRphvUsg/master.m3u8", source: "Destacados HD" },
    { id: "fhd_13t", name: "13 Teleseries HD", img: "https://i.imgur.com/csBNi2L.png", category: "SERIES", categoryName: "Destacados HD", streamUrl: "https://origin.dpsgo.com/ssai/event/f4TrySe8SoiGF8Lu3EIq1g/master.m3u8", source: "Destacados HD" }
  ];

  var EMBED_SERVERS = [
    { id: "auto", label: "Auto (Mejor)" },
    { id: "vidfast", label: "Servidor 1 (VidFast HD)", probeUrl: "https://vidfast.vc/" },
    { id: "vidlink", label: "Servidor 2 (VidLink HD)", probeUrl: "https://vidlink.pro/" },
    { id: "vidprime", label: "Servidor 3 (VidPrime HD)", probeUrl: "https://vidprime.top/" },
    { id: "openplayer", label: "Servidor 4 (OpenPlayer)", probeUrl: "https://openplayer.sbs/" }
  ];

  var DEFAULT_SERVER_ORDER = ["vidfast", "vidlink", "vidprime", "openplayer"];
  var PROBE_CACHE_KEY = "bora_embed_rank_v6";
  var PROBE_TTL_MS = 15 * 60 * 1000;
  var _rankedServers = null;
  var _rankTimestamp = 0;
  var _probeInFlight = false;
  var _probeWaiters = [];

  function isValidServerList(list) {
    return Array.isArray(list) && list.length > 0;
  }

  function loadCachedServerRank() {
    if (isValidServerList(_rankedServers) && (Date.now() - _rankTimestamp) < PROBE_TTL_MS) {
      return _rankedServers;
    }
    try {
      var raw = global.sessionStorage ? global.sessionStorage.getItem(PROBE_CACHE_KEY) : "";
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && isValidServerList(parsed.ranked) && (Date.now() - Number(parsed.ts || 0)) < PROBE_TTL_MS) {
          _rankedServers = parsed.ranked.slice();
          _rankTimestamp = Number(parsed.ts || 0);
          return _rankedServers;
        }
      }
    } catch (_) {}
    return null;
  }

  function saveCachedServerRank(ranked) {
    if (!isValidServerList(ranked)) return;
    _rankedServers = ranked.slice();
    _rankTimestamp = Date.now();
    try {
      if (global.sessionStorage) {
        global.sessionStorage.setItem(PROBE_CACHE_KEY, JSON.stringify({ ts: _rankTimestamp, ranked: _rankedServers }));
      }
    } catch (_) {}
  }

  function getRankedEmbedServers() {
    var cached = loadCachedServerRank();
    return cached ? cached.slice() : DEFAULT_SERVER_ORDER.slice();
  }

  function getBestEmbedServerId() {
    var ranked = getRankedEmbedServers();
    return ranked[0] || "vidfast";
  }

  function getEmbedServerLabel(id) {
    for (var i = 0; i < EMBED_SERVERS.length; i++) {
      if (EMBED_SERVERS[i].id === id) return EMBED_SERVERS[i].label;
    }
    return id || "Servidor 1 (VidFast HD)";
  }

  function probeSingleServer(srv, priorityIdx, done) {
    var settled = false;
    var t0 = Date.now();
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      done({ id: srv.id, ok: false, ms: 99999, score: 99999 + priorityIdx, priority: priorityIdx });
    }, 3500);

    try {
      if (typeof global.fetch !== "function") {
        clearTimeout(timer);
        settled = true;
        done({ id: srv.id, ok: false, ms: 99999, score: 99999 + priorityIdx, priority: priorityIdx });
        return;
      }
      global.fetch(srv.probeUrl, { mode: "no-cors", cache: "no-store" }).then(function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        var elapsed = Math.max(1, Date.now() - t0);
        done({ id: srv.id, ok: true, ms: elapsed, score: elapsed + (priorityIdx * 600), priority: priorityIdx });
      }, function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        done({ id: srv.id, ok: false, ms: 99999, score: 99999 + priorityIdx, priority: priorityIdx });
      });
    } catch (_) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        done({ id: srv.id, ok: false, ms: 99999, score: 99999 + priorityIdx, priority: priorityIdx });
      }
    }
  }

  function probeBestEmbedServer(callback) {
    var cached = loadCachedServerRank();
    if (cached) {
      if (typeof callback === "function") callback(cached.slice());
      return;
    }
    if (typeof callback === "function") _probeWaiters.push(callback);
    if (_probeInFlight) return;
    _probeInFlight = true;

    var targets = EMBED_SERVERS.filter(function (s) { return !!s.probeUrl; });
    var results = [];
    var remaining = targets.length;

    if (!remaining) {
      _probeInFlight = false;
      var defList = DEFAULT_SERVER_ORDER.slice();
      while (_probeWaiters.length) {
        var cb0 = _probeWaiters.shift();
        try { cb0(defList.slice()); } catch (_) {}
      }
      return;
    }

    targets.forEach(function (srv, idx) {
      probeSingleServer(srv, idx, function (res) {
        results.push(res);
        remaining -= 1;
        if (remaining <= 0) {
          results.sort(function (a, b) {
            if (a.ok !== b.ok) return a.ok ? -1 : 1;
            if (a.score !== b.score) return a.score - b.score;
            return a.priority - b.priority;
          });
          var anyOk = results.some(function (r) { return r.ok; });
          var ranked = anyOk
            ? results.map(function (r) { return r.id; })
            : DEFAULT_SERVER_ORDER.slice();
          saveCachedServerRank(ranked);
          _probeInFlight = false;
          while (_probeWaiters.length) {
            var cb = _probeWaiters.shift();
            try { cb(ranked.slice()); } catch (_) {}
          }
        }
      });
    });
  }

  function buildServerEmbedUrl(serverId, kind, id, season, episode, fallbackEmbed) {
    var srv = (!serverId || serverId === "auto") ? getBestEmbedServerId() : serverId;
    var mediaKind = (kind === "tv" || kind === "anime" || kind === "novel") ? "tv" : "movie";
    var rawId = String(id || "").trim();
    var numericId = rawId.replace(/[^0-9]/g, "");
    var sNum = Number(season || 1) || 1;
    var eNum = Number(episode || 1) || 1;

    if (srv === "openplayer") {
      if (fallbackEmbed && /openplayer\.sbs\/e\//i.test(fallbackEmbed)) return fallbackEmbed;
      if (rawId) {
        return mediaKind === "tv"
          ? ("https://openplayer.sbs/e/tv/" + encodeURIComponent(rawId) + "/" + sNum + "/" + eNum)
          : ("https://openplayer.sbs/e/movie/" + encodeURIComponent(rawId));
      }
      return fallbackEmbed || "";
    }
    if (srv === "vidlink" && numericId) {
      return mediaKind === "tv"
        ? ("https://vidlink.pro/tv/" + numericId + "/" + sNum + "/" + eNum + "?primaryColor=00a8ff&autoplay=true")
        : ("https://vidlink.pro/movie/" + numericId + "?primaryColor=00a8ff&autoplay=true");
    }
    if (srv === "vidfast" && numericId) {
      return mediaKind === "tv"
        ? ("https://vidfast.vc/tv/" + numericId + "/" + sNum + "/" + eNum + "?autoPlay=true&theme=00a8ff")
        : ("https://vidfast.vc/movie/" + numericId + "?autoPlay=true&theme=00a8ff");
    }
    if (srv === "vidprime" && numericId) {
      return mediaKind === "tv"
        ? ("https://vidprime.top/tv/" + numericId + "/" + sNum + "/" + eNum)
        : ("https://vidprime.top/movie/" + numericId);
    }
    if (numericId) {
      return mediaKind === "tv"
        ? ("https://vidfast.vc/tv/" + numericId + "/" + sNum + "/" + eNum + "?autoPlay=true&theme=00a8ff")
        : ("https://vidfast.vc/movie/" + numericId + "?autoPlay=true&theme=00a8ff");
    }
    if (fallbackEmbed) return fallbackEmbed;
    if (!rawId) return "";
    return mediaKind === "tv"
      ? ("https://openplayer.sbs/e/tv/" + encodeURIComponent(rawId) + "/" + sNum + "/" + eNum)
      : ("https://openplayer.sbs/e/movie/" + encodeURIComponent(rawId));
  }

  global.OpenPlayerConfig = {
    DEFAULT_API_BASE: "https://openplayer.sbs",
    EMBED_SERVERS: EMBED_SERVERS,
    buildServerEmbedUrl: buildServerEmbedUrl,
    probeBestEmbedServer: probeBestEmbedServer,
    getBestEmbedServerId: getBestEmbedServerId,
    getRankedEmbedServers: getRankedEmbedServers,
    getEmbedServerLabel: getEmbedServerLabel,
    CURRENT_YEAR: CURRENT_YEAR,
    PAGE_LIMIT: 20,
    GENRES: GENRES,
    GENRE_LABELS: GENRE_LABELS,
    STATIC_IPTV_CATEGORIES: STATIC_IPTV_CATEGORIES,
    STATIC_FEATURED_HD_CHANNELS: STATIC_FEATURED_HD_CHANNELS,
    I18N: I18N,
    ICONS: ICONS,
    DEMO_HLS_STREAM: DEMO_HLS_STREAM,
    KEY_CODES: {
      BACK_WEBOS: 461,
      BACK_TIZEN: 10009,
      ANDROID_BACK: 4,
      DPAD_CENTER: 23,
      CH_UP: 427,
      CH_DOWN: 428,
      PLAY: 415,
      PAUSE: 19,
      RW: 412,
      FF: 417,
      MEDIA_PLAY_PAUSE: 179,
      MEDIA_NEXT: 176,
      MEDIA_PREV: 177,
      MEDIA_RW: 227,
      MEDIA_FF: 228
    }
  };

  global.t = function (key, vars) {
    var lang = "es";
    try {
      if (global.OpenPlayerStorage) {
        lang = global.OpenPlayerStorage.getSettings().uiLang || "es";
      }
    } catch (_) {}
    var dict = I18N[lang] || I18N.es;
    var text = dict[key] || I18N.es[key] || key;
    if (vars && typeof vars === "object") {
      Object.keys(vars).forEach(function (k) {
        text = text.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
      });
    }
    return text;
  };
})(window);
