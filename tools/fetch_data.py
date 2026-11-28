#!/usr/bin/env python3
"""Собирает статистику DEMORIX//GRIND: Steam Web API + публичный профиль PSN (psnprofiles).

Ключ Steam берётся ТОЛЬКО из переменной окружения STEAM_API_KEY (в GitHub — Secret).
В репозиторий и в JS ключ не попадает никогда.

    STEAM_API_KEY=xxxx python tools/fetch_data.py

Пишет data/steam.json и data/psn.json. Если PSN недоступен (Cloudflare режет
IP GitHub Actions), старый psn.json остаётся нетронутым — сборка не падает.
"""

from __future__ import annotations

import html
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

STEAM_ID = "76561198338694797"
STEAM_KEY = os.environ.get("STEAM_API_KEY", "").strip()
PSN_ID = os.environ.get("PSN_ID", "Demor13777").strip()

UA_STEAM = "demorix-grind/1.0 (+https://demorix777.github.io/demorix-grind/)"
UA_BROWSER = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

# Обложки Steam: у новых игр нет capsule/header (404), зато есть library_hero.
# Порядок = от самой подходящей под 16:9 к запасной.
IMG_CHAIN = (
    "https://cdn.cloudflare.steamstatic.com/steam/apps/{id}/capsule_616x353.jpg",
    "https://cdn.cloudflare.steamstatic.com/steam/apps/{id}/header.jpg",
    "https://cdn.cloudflare.steamstatic.com/steam/apps/{id}/library_hero.jpg",
)
HERO_URL = "https://cdn.cloudflare.steamstatic.com/steam/apps/{id}/library_hero.jpg"

now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")


def get(url: str, ua: str = UA_STEAM, timeout: int = 25, retries: int = 3) -> bytes:
    last = None
    for attempt in range(retries):
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": ua,
                "Accept": "application/json, text/html;q=0.9, */*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9,ru;q=0.8",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (400, 401, 403, 404):
                raise
            time.sleep(2 + attempt * 3)
        except Exception as e:  # noqa: BLE001 - сеть бывает любой
            last = e
            time.sleep(2 + attempt * 3)
    raise last  # type: ignore[misc]


def get_json(url: str, **kw):
    return json.loads(get(url, **kw).decode("utf-8", "replace"))


def get_curl(url: str, ua: str = UA_BROWSER, timeout: int = 40) -> bytes:
    """psnprofiles стоит за Cloudflare: python-urllib отдаёт 403 по отпечатку TLS,
    а curl с тем же UA проходит. Поэтому HTML тянем curl-ом, если он есть.

    Опционально PSN_PROXY (шаблон с {url}) — свой прокси, если psnprofiles начнёт
    резать IP GitHub Actions совсем.
    """
    proxy = os.environ.get("PSN_PROXY", "").strip()
    if proxy:
        from urllib.parse import quote

        url = proxy.replace("{url}", quote(url, safe=""))
    if not shutil.which("curl"):
        return get(url, ua=ua, timeout=timeout)
    out = subprocess.run(
        [
            "curl", "-sS", "--compressed", "-L", "--max-time", str(timeout),
            "-A", ua,
            "-H", "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "-H", "Accept-Language: en-US,en;q=0.9,ru;q=0.8",
            "-H", "Upgrade-Insecure-Requests: 1",
            "-H", "Sec-Fetch-Dest: document",
            "-H", "Sec-Fetch-Mode: navigate",
            "-H", "Sec-Fetch-Site: none",
            url,
        ],
        capture_output=True,
        timeout=timeout + 10,
    )
    if out.returncode != 0:
        raise RuntimeError(f"curl {out.returncode}: {out.stderr.decode('utf-8', 'replace')[:200]}")
    body = out.stdout
    if len(body) < 5000:
        raise RuntimeError(f"PSN вернул подозрительно короткий ответ ({len(body)} Б) — вероятно Cloudflare")
    return body


# ─────────────────────────────── Steam ────────────────────────────────


def head_ok(url: str, cache: dict) -> bool:
    if url in cache:
        return cache[url]
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA_STEAM})
        with urllib.request.urlopen(req, timeout=15) as r:
            cache[url] = r.status == 200
    except Exception:
        cache[url] = False
    return cache[url]


def resolve_steam_image(gd: dict, cache: dict) -> dict:
    ok = [u.format(id=gd["appid"]) for u in IMG_CHAIN if head_ok(u.format(id=gd["appid"]), cache)]
    gd["img"] = ok[0] if ok else ""
    gd["fallback_img"] = ok[1] if len(ok) > 1 else ""
    hero = HERO_URL.format(id=gd["appid"])
    gd["hero"] = hero if head_ok(hero, cache) else ""
    return gd


def steam_summary() -> dict:
    d = get_json(
        "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/"
        f"?key={STEAM_KEY}&steamids={STEAM_ID}"
    )
    players = d.get("response", {}).get("players") or []
    if not players:
        raise RuntimeError("Steam не вернул профиль — проверь ключ/STEAM_ID")
    p = players[0]
    return {
        "steamid": p.get("steamid"),
        "name": p.get("personaname"),
        "realname": p.get("realname", ""),
        "avatar": p.get("avatarfull"),
        "url": p.get("profileurl"),
        "country": p.get("loccountrycode", ""),
        "created": p.get("timecreated"),
        "state": p.get("personastate", 0),
        "lastlogoff": p.get("lastlogoff", 0),
    }


def steam_level() -> int | None:
    try:
        d = get_json(
            "https://api.steampowered.com/IPlayerService/GetSteamLevel/v1/"
            f"?key={STEAM_KEY}&steamid={STEAM_ID}"
        )
        return d.get("response", {}).get("player_level")
    except Exception:
        return None


def steam_games() -> tuple[list[dict], int]:
    d = get_json(
        "https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/"
        f"?key={STEAM_KEY}&steamid={STEAM_ID}"
        "&include_appinfo=1&include_played_free_games=1&include_free_sub=1"
    )
    resp = d.get("response", {})
    games = resp.get("games") or []
    return games, resp.get("game_count") or len(games)


def steam_achievements(appid: int) -> dict | None:
    """{} = ачивок нет; None = получить не удалось."""
    url = (
        "https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/"
        f"?key={STEAM_KEY}&steamid={STEAM_ID}&appid={appid}&l=english"
    )
    try:
        d = get_json(url)
    except urllib.error.HTTPError:
        return {}
    except Exception:
        return None
    st = d.get("playerstats") or {}
    if st.get("error"):
        return {}
    achievements = st.get("achievements") or []
    if not achievements:
        return {}
    unlocked = [a for a in achievements if a.get("achieved")]
    hidden = [a for a in achievements if a.get("hidden")][:0]
    del hidden
    return {
        "total": len(achievements),
        "unlocked": len(unlocked),
        "unlock_times": sorted(
            [a.get("unlocktime", 0) for a in unlocked if a.get("unlocktime")], reverse=True
        )[:1],
    }


def build_steam() -> dict:
    print("steam: профиль…", flush=True)
    profile = steam_summary()
    level = steam_level()
    raw, count = steam_games()
    print(f"steam: {count} игр, тяну ачивки…", flush=True)

    games: list[dict] = []
    for g in raw:
        appid = g["appid"]
        games.append(
            {
                "appid": appid,
                "name": g.get("name") or f"App {appid}",
                "hours": round(g.get("playtime_forever", 0) / 60, 1),
                "hours_2w": round(g.get("playtime_2weeks", 0) / 60, 1),
                "last_played": g.get("rtime_last_played", 0),
                "icon": f"https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/{appid}/{g.get('img_icon_url', '')}.jpg"
                if g.get("img_icon_url")
                else "",
                "img": "",
                "fallback_img": "",
                "hero": "",
                "store": f"https://store.steampowered.com/app/{appid}/",
            }
        )

    games.sort(key=lambda x: -x["hours"])

    def job(gd: dict):
        try:
            gd["ach"] = steam_achievements(gd["appid"])
        except Exception:
            gd["ach"] = None
        return gd

    done = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        for gd in pool.map(job, games):
            done += 1
            if done % 25 == 0:
                print(f"  ачивки {done}/{len(games)}", flush=True)

    print("steam: обложки…", flush=True)
    img_cache: dict = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda gd: resolve_steam_image(gd, img_cache), games))
    noimg = [g["name"] for g in games if not g["img"]]
    print(
        f"  без обложки: {len(noimg)}"
        + (" → " + ", ".join(noimg[:6]) if noimg else ""),
        flush=True,
    )

    total_ach = unlocked_ach = platinums = 0
    for gd in games:
        a = gd.get("ach")
        if not a:
            gd["pct"] = None
            gd["platinum"] = False
            continue
        total, unlocked = a["total"], a["unlocked"]
        gd["pct"] = round(unlocked * 100 / total, 1) if total else None
        gd["platinum"] = bool(total) and unlocked >= total
        total_ach += total
        unlocked_ach += unlocked
        if gd["platinum"]:
            platinums += 1
        gd["last_unlock"] = (a.get("unlock_times") or [0])[0]

    played = [g for g in games if g["hours"] > 0]
    hours_total = round(sum(g["hours"] for g in games))
    return {
        "updated": now_iso,
        "profile": profile,
        "level": level,
        "totals": {
            "games": len(games),
            "games_counted": count,
            "played": len(played),
            "never_played": len(games) - len(played),
            "hours": hours_total,
            "hours_2w": round(sum(g["hours_2w"] for g in games), 1),
            "platinum": platinums,
            "achievements_total": total_ach,
            "achievements_unlocked": unlocked_ach,
            "completion": round(unlocked_ach * 100 / total_ach, 1) if total_ach else None,
            "games_with_achievements": sum(1 for g in games if g.get("pct") is not None),
        },
        "recent": sorted(
            [g for g in games if g["hours_2w"] > 0], key=lambda x: -x["hours_2w"]
        )[:8],
        "games": games,
    }


# ─────────────────────────────── PSN ──────────────────────────────────


def _text(fragment: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", fragment)).strip()


def parse_psn_games(page: str) -> list[dict]:
    rows_start = page.find('id="gamesTable"')
    if rows_start < 0:
        return []
    table = page[rows_start : page.find("</table>", rows_start)]

    games: list[dict] = []
    for tr in re.split(r"<tr\b", table)[1:]:
        m = re.search(r'class="title"[^>]*href="([^"]+)"[^>]*>([^<]+)</a>', tr)
        if not m:
            continue
        href, name = m.group(1), html.unescape(m.group(2)).strip()
        img_m = re.search(r'<img src="(https://img\.psnprofiles\.com/game/[^"]+)"', tr)
        prog = re.search(r"<b>(\d+)</b>\s*of\s*<b>(\d+)</b>\s*Trophies", tr)
        all_t = re.search(r"All\s*<b>(\d+)</b>\s*Trophies", tr)
        pct = re.search(r'<div class="progress-bar">\s*<span>([\d.]+)%</span>', tr)
        rank = re.search(r'<span class="game-rank ([A-Z][+\-]?)">', tr)
        plat = re.search(r'<span title="Platinum Rarity" class="platinum[^"]*">([\d.]+)%', tr)
        comp = re.search(r'<span title="Completion Rate" class="completion\s*">([\d.]+)%', tr)
        plat_earned = bool(re.search(r'class="platinum[^"]*earned"', tr))
        platforms = re.findall(r'class="tag platform \w+"[^>]*>([A-Z0-9]+)<', tr)
        trophies = {}
        for tier in ("gold", "silver", "bronze"):
            t = re.search(rf'class="icon-sprite {tier}"></span><span>(\d+)</span>', tr)
            trophies[tier] = int(t.group(1)) if t else 0
        if prog:
            earned, total = int(prog.group(1)), int(prog.group(2))
        elif all_t:
            earned = total = int(all_t.group(1))
        else:
            earned, total = 0, 0
        pct_val = float(pct.group(1)) if pct else (round(earned * 100 / total, 1) if total else 0)
        games.append(
            {
                "id": href.split("/trophies/")[-1].split("/")[0].split("-")[0],
                "name": name,
                # /s/ = 100x100, /m/ = 200x200, /l/ = 320x320 — берём самое крупное,
                # что отдаёт psnprofiles, иначе обложки мылят на карточках
                "img": (img_m.group(1).replace("/game/s/", "/game/l/") if img_m else ""),
                "fallback_img": (img_m.group(1).replace("/game/s/", "/game/m/") if img_m else ""),
                "platforms": platforms,
                "earned": earned,
                "total": total,
                "pct": pct_val,
                "rank": rank.group(1) if rank else "",
                "platinum_rarity": float(plat.group(1)) if plat else None,
                "completion_rate": float(comp.group(1)) if comp else None,
                "trophies": trophies,
                "has_platinum": plat is not None,
                "platinum": plat_earned or (total > 0 and earned >= total),
                "url": f"https://psnprofiles.com{href}",
            }
        )

    return games


def build_psn() -> dict:
    print("psn: psnprofiles…", flush=True)
    page = get_curl(f"https://psnprofiles.com/{PSN_ID}").decode("utf-8", "replace")
    games = parse_psn_games(page)
    if not games:
        raise RuntimeError("PSN: ни одной игры не распарсил — вёрстка поменялась (или Cloudflare)?")

    # psnprofiles отдаёт 100 игр на страницу и хвост прячет за «Show N more games»,
    # дальше — ?page=N. Без этого библиотека молча обрезается на сотне.
    seen = {g["id"] for g in games}
    for n in range(2, 9):
        try:
            more = get_curl(f"https://psnprofiles.com/{PSN_ID}?page={n}").decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            print(f"  psn: страница {n} не открылась ({e})", flush=True)
            break
        fresh = [g for g in parse_psn_games(more) if g["id"] not in seen]
        if not fresh:
            break
        games.extend(fresh)
        seen.update(g["id"] for g in fresh)
        print(f"  psn: страница {n} +{len(fresh)}", flush=True)
    print(f"  psn: игр всего {len(games)}", flush=True)

    bar_m = re.search(r'id="user-bar".*?</ul>', page, re.S)
    bar = bar_m.group(0) if bar_m else page[:80000]
    stats_m = re.search(r'<div class="stats flex">(.*?)</div>\s*<script', page, re.S)
    stats = stats_m.group(1) if stats_m else ""

    def tier_num(cls: str) -> int:
        t = re.search(rf'<li class="{cls}">\s*<span[^>]*></span>\s*([\d,]+)', bar)
        return int(t.group(1).replace(",", "")) if t else 0

    def stat(label: str) -> str | None:
        t = re.search(rf'([\d.,]+%?)<span>{re.escape(label)}</span>', stats)
        return t.group(1).replace(",", "") if t else None

    def stat_int(label: str) -> int | None:
        v = stat(label)
        return int(float(v)) if v is not None else None

    level_m = re.search(r'level-box[^"]*".*?<span>(\d+)</span>', bar, re.S)
    avatar_m = re.search(r'class="avatar"[^>]*>\s*(?:<div[^>]*>\s*)?<img src="([^"]+)"', page)
    if not avatar_m:
        avatar_m = re.search(r'<img src="(https://i\.psnprofiles\.com/avatars/[^"]+)"', page)

    plat_games = [g for g in games if g["platinum"]]
    return {
        "updated": now_iso,
        "profile": {
            "psn_id": PSN_ID,
            "url": f"https://psnprofiles.com/{PSN_ID}",
            "level": int(level_m.group(1)) if level_m else None,
            "avatar": avatar_m.group(1) if avatar_m else "",
            "country": "ES",
            "rank_world": stat_int("World Rank"),
            "rank_country": stat_int("Country Rank"),
            "views": stat_int("Views"),
            "perp": stat("Trophies Per Day"),
        },
        "totals": {
            "games": len(games),
            "platinum": tier_num("platinum"),
            "gold": tier_num("gold"),
            "silver": tier_num("silver"),
            "bronze": tier_num("bronze"),
            "trophies": tier_num("total"),
            "platinumed_games": len(plat_games),
            "completed_games": stat_int("Completed Games"),
            "completion_pct": float(stat("Completion").rstrip("%")) if stat("Completion") else None,
            "unearned": stat_int("Unearned Trophies"),
            "trophies_earned": sum(g["earned"] for g in games),
            "trophies_total": sum(g["total"] for g in games),
        },
        "recent": games[:6],
        "games": games,
    }


# ─────────────────────────────── main ─────────────────────────────────


def write(name: str, payload: dict) -> None:
    DATA.mkdir(exist_ok=True)
    path = DATA / name
    clean = json.loads(json.dumps(payload, ensure_ascii=False))
    path.write_text(
        json.dumps(clean, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"  → {path.relative_to(ROOT)}  ({path.stat().st_size // 1024} КБ)")


def main() -> int:
    only = [a for a in sys.argv[1:] if not a.startswith("-")]
    want_steam = not only or "steam" in only
    want_psn = not only or "psn" in only

    if want_steam:
        if not STEAM_KEY:
            print("!! STEAM_API_KEY не задан — Steam пропущен", file=sys.stderr)
        else:
            steam = build_steam()
            write("steam.json", steam)
            t = steam["totals"]
            print(
                f"steam ok: {t['games']} игр / {t['hours']} ч / платин {t['platinum']} / "
                f"ачивок {t['achievements_unlocked']}/{t['achievements_total']}"
            )

    if want_psn:
        try:
            psn = build_psn()
            write("psn.json", psn)
            t = psn["totals"]
            print(f"psn ok: {t['games']} игр / трофеев {t['trophies']} / платин {t['platinum']}")
        except Exception as e:  # noqa: BLE001
            print(f"!! PSN не собрался: {e}", file=sys.stderr)
            print("   старый data/psn.json оставлен как есть", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
