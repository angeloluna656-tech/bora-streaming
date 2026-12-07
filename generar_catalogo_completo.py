"""Genera data/catalog-full.json con el 100% del catalogo de openplayer.sbs en formato ultracompacto v2."""

import argparse
import datetime
import gzip
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = "https://openplayer.sbs"
ROOT = Path(__file__).resolve().parent
OUT_PATH = ROOT / "data" / "catalog-full.json"
CACHE_PATH = ROOT / "cache" / "catalog_build_progress.json"
IMG_BASE = "https://image.tmdb.org/t/p/w500/"

GENRE_SLUGS = [
    "accion", "aventura", "animacion", "comedia", "ciencia-ficcion",
    "terror", "suspense", "drama", "familia", "fantasia",
    "crimen", "misterio", "romance", "documental", "historia",
    "belica", "musica", "western", "pelicula-de-tv",
]
GENRE_INDEX = {slug: i for i, slug in enumerate(GENRE_SLUGS)}


def fetch_json_polite(path: str, pause_sec: float = 0.22) -> dict:
    """Consulta openplayer.sbs respetando pausas y backoff adaptativo ante HTTP 429."""
    url = BASE + path
    backoffs = [15, 25, 35, 45, 50, 55, 60, 60]
    for attempt in range(len(backoffs) + 1):
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0",
                "Accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                raw = resp.read().decode("utf-8")
            time.sleep(pause_sec)
            return json.loads(raw)
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt < len(backoffs):
                wait_s = backoffs[attempt]
                print(f"HTTP 429 en {path}, esperando {wait_s}s...", flush=True)
                time.sleep(wait_s)
                continue
            if exc.code >= 500 and attempt < len(backoffs):
                time.sleep(8)
                continue
            raise
        except Exception as exc:
            if attempt < len(backoffs):
                print(f"Error en {path} ({exc}), reintentando en 5s...", flush=True)
                time.sleep(5)
                continue
            raise
    raise RuntimeError(f"Agotados reintentos en {path}")


def shrink_img(url: str) -> str:
    u = str(url or "").strip()
    if u.startswith(IMG_BASE):
        return u[len(IMG_BASE):]
    return u


def save_progress(state: dict, ci_mode: bool) -> None:
    if ci_mode:
        return
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(json.dumps(state, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def load_progress(ci_mode: bool) -> dict:
    if ci_mode or not CACHE_PATH.is_file():
        return {}
    try:
        return json.loads(CACHE_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {}


def main() -> None:
    parser = argparse.ArgumentParser(description="Genera data/catalog-full.json")
    parser.add_argument("--ci", action="store_true", help="No usa cache local en disco")
    args = parser.parse_args()
    ci_mode = bool(args.ci)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    prog = load_progress(ci_mode)

    # 1. Genre totals
    if not prog.get("genreTotals"):
        print("1/7 Obteniendo indice de generos...", flush=True)
        idx_data = fetch_json_polite("/api/movies")
        gt = {}
        for g in idx_data.get("genres") or []:
            if isinstance(g, dict) and g.get("name"):
                gt[g["name"]] = int(g.get("total") or 0)
        prog["genreTotals"] = gt
        save_progress(prog, ci_mode)
    genre_totals = prog["genreTotals"]
    print(f"Generos: {len(genre_totals)}", flush=True)

    # 2. Channels
    if not prog.get("channelsDone"):
        print("2/7 Descargando canales en vivo...", flush=True)
        channels = []
        seen_c = set()
        page = 1
        pages = 1
        while page <= pages:
            d = fetch_json_polite(f"/api/channels?page={page}&limit=20")
            pages = int(d.get("pages") or 1)
            for c in d.get("channels") or d.get("items") or []:
                cid = str(c.get("id") or c.get("name"))
                if cid in seen_c:
                    continue
                seen_c.add(cid)
                channels.append([
                    cid,
                    str(c.get("name") or "Canal"),
                    str(c.get("category") or "GENERAL"),
                    shrink_img(c.get("img") or ""),
                    str(c.get("embed") or c.get("streamUrl") or c.get("url") or ""),
                ])
            page += 1
        prog["channels"] = channels
        prog["channelsDone"] = True
        save_progress(prog, ci_mode)
    print(f"Canales: {len(prog['channels'])}", flush=True)

    # 3. Novels
    if not prog.get("novelsDone"):
        print("3/7 Descargando todas las novelas...", flush=True)
        novels = []
        seen_n = set()
        page = 1
        pages = 1
        while page <= pages:
            d = fetch_json_polite(f"/api/novels?page={page}&limit=20")
            pages = int(d.get("pages") or 1)
            for n in d.get("items") or []:
                nid = str(n.get("id"))
                if nid in seen_n:
                    continue
                seen_n.add(nid)
                novels.append([
                    nid,
                    str(n.get("name") or "Novela"),
                    int(n["year"]) if n.get("year") else None,
                    shrink_img(n.get("img") or ""),
                ])
            page += 1
        prog["novels"] = novels
        prog["novelsDone"] = True
        save_progress(prog, ci_mode)
    print(f"Novelas: {len(prog['novels'])}", flush=True)

    # Helper for paginated episodic lists
    def download_all_episodic(prog_key: str, endpoint: str, label: str, fallback_name: str) -> None:
        done_key = prog_key + "Done"
        next_key = prog_key + "NextPage"
        pages_key = prog_key + "Pages"
        if prog.get(done_key):
            print(f"{label} ya descargado ({len(prog.get(prog_key, []))})", flush=True)
            return
        rows = prog.get(prog_key) or []
        seen = {row[0]: True for row in rows}
        page = int(prog.get(next_key) or 1)
        pages = int(prog.get(pages_key) or 1)
        while page <= pages:
            d = fetch_json_polite(f"{endpoint}?page={page}&limit=20")
            pages = int(d.get("pages") or pages or 1)
            for it in d.get("items") or []:
                eid = str(it.get("id"))
                if eid in seen:
                    continue
                seen[eid] = True
                rows.append([
                    eid,
                    str(it.get("name") or fallback_name),
                    int(it["year"]) if it.get("year") else None,
                    shrink_img(it.get("img") or ""),
                ])
            prog[prog_key] = rows
            prog[next_key] = page + 1
            prog[pages_key] = pages
            if page % 10 == 0 or page == pages:
                print(f"{label}: pagina {page}/{pages} -> {len(rows)} items", flush=True)
                save_progress(prog, ci_mode)
            page += 1
        prog[done_key] = True
        save_progress(prog, ci_mode)

    # 4. Series
    download_all_episodic("series", "/api/tv", "4/7 Series", "Serie")

    # 5. Animes
    download_all_episodic("animes", "/api/animes", "5/7 Animes", "Anime")

    # 6. All movies
    if not prog.get("moviesDone"):
        print("6/7 Descargando todas las peliculas...", flush=True)
        movies = prog.get("movies") or []
        movies_idx = {row[0]: i for i, row in enumerate(movies)}
        page = int(prog.get("moviesNextPage") or 1)
        pages = int(prog.get("moviesPages") or 1)
        while page <= pages:
            d = fetch_json_polite(f"/api/movies?page={page}&limit=20")
            pages = int(d.get("pages") or pages or 1)
            for m in d.get("items") or []:
                mid = str(m.get("id"))
                g_idxs = [GENRE_INDEX[g] for g in (m.get("genres") or []) if g in GENRE_INDEX]
                if mid not in movies_idx:
                    row = [
                        mid,
                        str(m.get("name") or "Sin titulo"),
                        int(m["year"]) if m.get("year") else None,
                        shrink_img(m.get("img") or ""),
                    ]
                    if g_idxs:
                        row.append(g_idxs)
                    movies_idx[mid] = len(movies)
                    movies.append(row)
                elif g_idxs:
                    row = movies[movies_idx[mid]]
                    cur_g = row[4] if len(row) > 4 else []
                    for gi in g_idxs:
                        if gi not in cur_g:
                            cur_g.append(gi)
                    if cur_g:
                        if len(row) > 4:
                            row[4] = cur_g
                        else:
                            row.append(cur_g)
            prog["movies"] = movies
            prog["moviesNextPage"] = page + 1
            prog["moviesPages"] = pages
            if page % 25 == 0 or page == pages:
                print(f"6/7 Peliculas: pagina {page}/{pages} -> {len(movies)} unicas", flush=True)
                save_progress(prog, ci_mode)
            page += 1
        prog["moviesDone"] = True
        save_progress(prog, ci_mode)
    else:
        print(f"6/7 Peliculas ya descargadas ({len(prog.get('movies', []))})", flush=True)

    # 7. Enrich genres from top 3 pages of each of 19 genres
    movies = prog["movies"]
    movies_idx = {row[0]: i for i, row in enumerate(movies)}
    done_genres = set(prog.get("genresDone") or [])
    if len(done_genres) < len(GENRE_SLUGS):
        print("7/7 Etiquetando generos destacados (top 3 paginas x 19 generos)...", flush=True)
        for slug in GENRE_SLUGS:
            if slug in done_genres:
                continue
            gi = GENRE_INDEX[slug]
            for gp in range(1, 4):
                d = fetch_json_polite(f"/api/movies?genre={slug}&page={gp}&limit=20")
                for m in d.get("items") or []:
                    mid = str(m.get("id"))
                    if mid not in movies_idx:
                        row = [
                            mid,
                            str(m.get("name") or "Sin titulo"),
                            int(m["year"]) if m.get("year") else None,
                            shrink_img(m.get("img") or ""),
                            [gi],
                        ]
                        movies_idx[mid] = len(movies)
                        movies.append(row)
                    else:
                        row = movies[movies_idx[mid]]
                        cur_g = row[4] if len(row) > 4 else []
                        if gi not in cur_g:
                            cur_g.append(gi)
                        if len(row) > 4:
                            row[4] = cur_g
                        else:
                            row.append(cur_g)
                if gp >= int(d.get("pages") or 1):
                    break
            done_genres.add(slug)
            prog["genresDone"] = list(done_genres)
            prog["movies"] = movies
            save_progress(prog, ci_mode)
        print(f"Generos etiquetados. Total peliculas: {len(movies)}", flush=True)

    payload = {
        "v": 2,
        "full": True,
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "imgBase": IMG_BASE,
        "genreSlugs": GENRE_SLUGS,
        "genreTotals": genre_totals,
        "m": prog["movies"],
        "s": prog["series"],
        "a": prog["animes"],
        "n": prog["novels"],
        "c": prog["channels"],
    }
    raw_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    OUT_PATH.write_bytes(raw_bytes)
    gz_bytes = gzip.compress(raw_bytes, compresslevel=9)

    print(
        f"COMPLETADO: pelis={len(payload['m'])}, series={len(payload['s'])}, "
        f"animes={len(payload['a'])}, novelas={len(payload['n'])}, canales={len(payload['c'])}",
        flush=True,
    )
    print(
        f"Archivo: {OUT_PATH} | Sin comprimir={len(raw_bytes)/1024:.1f} KB | "
        f"Gzip={len(gz_bytes)/1024:.1f} KB",
        flush=True,
    )

    if not ci_mode and CACHE_PATH.is_file():
        CACHE_PATH.unlink()


if __name__ == "__main__":
    main()
