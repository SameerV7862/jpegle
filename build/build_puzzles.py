"""Builds puzzles.js for jpegle.

For each subject: fetch its Wikipedia lead image (free-licensed Commons files only),
download a thumbnail, and capture Google Autocomplete suggestions for "<subject> " in six English-speaking
markets. Terms are ranked by combined position; local-only terms are dropped.
Run: python3 build/build_puzzles.py   (from the jpegle folder)
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, html, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "jpegle-builder/1.0 (educational game; contact via GitHub SameerV7862)"}
MAX_TERMS = 8

# (search phrase, Wikipedia article)
SUBJECTS = [
    ("eiffel tower", "Eiffel Tower"), ("mona lisa", "Mona Lisa"),
    ("statue of liberty", "Statue of Liberty"), ("golden gate bridge", "Golden Gate Bridge"),
    ("great wall of china", "Great Wall of China"), ("taj mahal", "Taj Mahal"),
    ("pizza", "Pizza"), ("golden retriever", "Golden Retriever"), ("sushi", "Sushi"),
    ("moon", "Moon"), ("mount everest", "Mount Everest"), ("grand canyon", "Grand Canyon"),
    ("colosseum", "Colosseum"), ("stonehenge", "Stonehenge"),
    ("pyramids of giza", "Giza pyramid complex"), ("big ben", "Big Ben"),
    ("sydney opera house", "Sydney Opera House"), ("niagara falls", "Niagara Falls"),
    ("bald eagle", "Bald eagle"), ("giant panda", "Giant panda"), ("tiger", "Tiger"),
    ("sunflower", "Common sunflower"), ("avocado", "Avocado"), ("taco", "Taco"),
    ("volcano", "Volcano"), ("tornado", "Tornado"), ("northern lights", "Aurora"),
    ("venus flytrap", "Venus flytrap"), ("octopus", "Octopus"), ("banana", "Banana"),
    ("penguin", "Penguin"), ("hot dog", "Hot dog"), ("croissant", "Croissant"),
    ("saturn", "Saturn"), ("great white shark", "Great white shark"),
    ("leaning tower of pisa", "Leaning Tower of Pisa"), ("machu picchu", "Machu Picchu"),
    ("bonsai", "Bonsai"), ("axolotl", "Axolotl"), ("capybara", "Capybara"),
    ("hummingbird", "Hummingbird"), ("lighthouse", "Lighthouse"),
    ("mount fuji", "Mount Fuji"), ("flamingo", "Flamingo"), ("sloth", "Sloth"),
]

def fetch(url, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or i == tries - 1:
                raise
            wait = int(e.headers.get("Retry-After") or 0) or 10 * (i + 1)
            print(f"  429, waiting {wait}s"); time.sleep(wait)
        except (urllib.error.URLError, TimeoutError):
            if i == tries - 1:
                raise
            time.sleep(3)

def get_json(url):
    return json.loads(fetch(url).decode("utf-8", "replace"))

def strip_html(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()

def images_for(articles):
    """One batched Wikipedia call + one batched Commons call for all articles."""
    q = urllib.parse.urlencode({"action": "query", "titles": "|".join(articles), "prop": "pageimages",
                                "piprop": "name", "redirects": 1, "format": "json"})
    res = get_json("https://en.wikipedia.org/w/api.php?" + q)["query"]
    alias = {a: a for a in articles}
    for key in ("normalized", "redirects"):
        for m in res.get(key, []):
            for a, cur in alias.items():
                if cur == m["from"]:
                    alias[a] = m["to"]
    page_img = {p["title"]: p.get("pageimage") for p in res["pages"].values()}
    files = sorted({"File:" + n for n in page_img.values() if n})
    q = urllib.parse.urlencode({"action": "query", "titles": "|".join(files), "prop": "imageinfo",
                                "iiprop": "url|extmetadata", "iiurlwidth": 960, "format": "json"})
    cres = get_json("https://commons.wikimedia.org/w/api.php?" + q)["query"]
    norm = {m["from"]: m["to"] for m in cres.get("normalized", [])}
    info = {}
    for p in cres["pages"].values():
        if "imageinfo" not in p:
            continue  # not on Commons => likely non-free
        ii = p["imageinfo"][0]; meta = ii.get("extmetadata", {})
        if meta.get("NonFree", {}).get("value") == "true":
            continue
        info[p["title"]] = {"thumb": ii["thumburl"], "page": ii["descriptionurl"],
            "author": strip_html(meta.get("Artist", {}).get("value", "Unknown"))[:120],
            "license": strip_html(meta.get("LicenseShortName", {}).get("value", ""))}
    out = {}
    for a in articles:
        name = page_img.get(alias[a])
        if name:
            f = "File:" + name
            out[a] = info.get(norm.get(f, f)) or info.get(f)
    return out

COUNTRIES = ["us", "gb", "ca", "au", "nz", "ie"]
MIN_COUNTRIES = 2  # a term must rank in >= 2 markets; drops local-only results
LOCAL_NOISE = ("near me", "tampa", "odessa", "florida", " fl", "st pete")

def suggestions(phrase, gl):
    q = urllib.parse.urlencode({"client": "chrome", "hl": "en", "gl": gl, "q": phrase + " "})
    return get_json("https://suggestqueries.google.com/complete/search?" + q)[1]

def to_terms(phrase):
    score, seen_in = {}, {}
    for gl in COUNTRIES:
        for rank, s in enumerate(suggestions(phrase, gl)):
            s = re.sub(r"\s+", " ", s.lower()).strip()
            if not s.startswith(phrase + " "):
                continue
            suffix = s[len(phrase):].strip()
            if not suffix or any(n in " " + suffix for n in LOCAL_NOISE):
                continue
            score[suffix] = score.get(suffix, 0) + (15 - rank)
            seen_in.setdefault(suffix, set()).add(gl)
        time.sleep(0.25)
    ranked = sorted((x for x in score if len(seen_in[x]) >= MIN_COUNTRIES), key=lambda x: -score[x])
    sing = lambda x: " ".join(w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w
                             for w in x.split())
    terms = []  # popularity order; "lego set" folds into "lego", "toys" into "toy"
    for suffix in ranked:
        for t in terms:
            if sing(suffix) == sing(t["t"]) or suffix.startswith(t["t"] + " "):
                t["aka"].append(suffix); break
            if t["t"].startswith(suffix + " "):
                t["aka"].append(t["t"]); t["t"] = suffix; break
        else:
            terms.append({"t": suffix, "aka": []})
    return terms[:MAX_TERMS]

def main():
    out, today = [], datetime.date.today().isoformat()
    imgs = images_for([a for _, a in SUBJECTS])
    for phrase, article in SUBJECTS:
        try:
            img = imgs.get(article)
            if not img:
                print("skip (no free image):", phrase); continue
            terms = to_terms(phrase)
            if len(terms) < 6:
                print("skip (too few terms):", phrase, terms); continue
            slug = re.sub(r"[^a-z0-9]+", "-", phrase).strip("-")
            ext = os.path.splitext(urllib.parse.urlparse(img["thumb"]).path)[1].lower() or ".jpg"
            fname = f"img/{slug}{ext}"
            path = os.path.join(ROOT, fname)
            if not os.path.exists(path):
                data = fetch(img["thumb"])
                with open(path, "wb") as f:
                    f.write(data)
                time.sleep(1.5)
            out.append({"subject": phrase, "img": fname, "terms": terms,
                        "credit": {"author": img["author"], "license": img["license"], "source": img["page"]}})
            print(f"ok  {phrase:24} {len(terms)} terms: " + ", ".join(t['t'] for t in terms))
        except Exception as e:
            print("error:", phrase, e)
    with open(os.path.join(ROOT, "puzzles.js"), "w") as f:
        f.write(f"// Generated {today} by build/build_puzzles.py. Term order = Google Autocomplete rank combined across US/UK/CA/AU/NZ/IE.\n")
        f.write("window.JPEGLE_DATA_DATE = " + json.dumps(today) + ";\n")
        f.write("window.JPEGLE_PUZZLES = " + json.dumps(out, indent=1) + ";\n")
    print(len(out), "puzzles written")

if __name__ == "__main__":
    main()
