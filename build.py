"""Build zanynik.com from src/ and data/.

    python3 build.py

Writes index.html, writing.html, videos.html (once there is a video), play.html, projects.html, ideas.html,
essays/*.html, works/, feed.xml, sitemap.xml, robots.txt and the redirect pages, which GitHub Pages
serves as they are. Pages of pieces that are no longer in the sources are deleted.

- src/essays/*.html   essay bodies; the first lines hold tag, topic, date, title and meta.
- images/essays/      a picture for each essay, with the same name as the essay.
- data/ideas.json     public ideas, exported from the idea atlas.
- data/journal.json   public history entries for those ideas.
- data/projects.json  which ideas the Projects page shows, in which group, and one line on each.
- data/games.json     the games on the Play page. Each game is a folder of its own in play/.
- data/works/*.json   published works (a script, an essay…): the blocks approved in slowclaw's Feed.
                      Pictures and films sit in works/<work id>/. Written by the works agent.

The home, Writing and Videos pages, the feed and the sitemap fill themselves from src/essays and
data/works, newest first, so publishing something needs no layout work.
"""
import datetime
import hashlib
import html
import json
import math
import pathlib
import re
import urllib.parse

ROOT = pathlib.Path(__file__).parent
SITE = "https://zanynik.com"

STATUS = {
    "spark": ("Spark", "#f2c230"),
    "exploring": ("Exploring", "#3aa7e0"),
    "building": ("Building", "#ff5b4a"),
    "shipped": ("Done", "#7cbf3a"),
    "parked": ("Parked", "#9a96b5"),
    "dead-end": ("Tested, not feasible", "#b06ae6"),
}
STEP = {"progress": "Progress", "learning": "Learning", "dead-end": "Dead end", "note": "Note"}
ORDER = ["building", "exploring", "spark", "shipped", "parked", "dead-end"]

# Topic of the pieces in a work, for the Writing page. A work can also name its own "topic".
TOPICS = {"moneyless-essays": "Economy", "mind-essays": "Mind", "ai-essays": "AI", "zero-profit-book": "Economy",
          "slowclaw-vision": "Building", "agentos-design": "Building"}
HAS_VIDEOS = False  # set in main(): the Videos tab appears with the first published film

e = html.escape


def address(path):
    return f"{SITE}/{'' if path == 'index.html' else path}"


def month(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).strftime("%b %Y")


def page(path, title, desc, body, section=""):
    up = "../" * path.count("/")
    tabs = [("writing.html", "Writing"), ("ideas.html", "Ideas"), ("play.html", "Play"), ("projects.html", "Projects"), ("index.html#about", "About")]
    if HAS_VIDEOS:
        tabs.insert(1, ("videos.html", "Videos"))
    nav = "".join(
        f'<a href="{up}{href}"{" aria-current=page" if href == path else " class=in" if href == section else ""}>{label}</a>'
        for href, label in tabs
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(address(path))}">
<link rel="alternate" type="application/rss+xml" title="zanynik" href="{up}feed.xml">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='22' fill='%23ff5b4a'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{up}style.css">
</head>
<body>
<header class="bar"><div class="wrap"><a class="me" href="{up}index.html">zanynik</a><nav>{nav}</nav></div></header>
<main class="wrap">
{body}
</main>
<footer><div class="wrap">
<span>Nikhil · zanynik</span>
<a href="https://github.com/zanynik">GitHub</a>
<a href="https://zanynik.github.io/book/">The book</a>
<a href="https://slowclaw.social">slowclaw.social</a>
<a href="{up}feed.xml">RSS feed</a>
<a href="https://github.com/zanynik/zanynik.com">Source of this site</a>
</div></footer>
</body>
</html>
"""


def load():
    ideas = json.loads((ROOT / "data/ideas.json").read_text())
    journal = json.loads((ROOT / "data/journal.json").read_text())
    by_id = {i["id"]: i for i in ideas}
    for i in ideas:
        i["path"] = []
    for j in sorted(journal, key=lambda j: j["at"]):
        for link in j["links"]:
            if link["id"] in by_id:
                by_id[link["id"]]["path"].append((j, link["type"]))
    return ideas, by_id


def essays():
    out = []
    for f in sorted((ROOT / "src/essays").glob("*.html")):
        text = f.read_text()
        head, body = text.split("-->", 1)
        meta = dict(re.findall(r"(\w+): (.*)", head))
        out.append({"slug": f.name, "body": body.strip(), **meta})
    return out


def sky(ideas):
    """A star map of the public ideas: one star each, artifacts tied to their project."""
    w, h = 600, 420
    pos = {}
    hubs = [i for i in ideas if any(k.get("parent") == i["id"] for k in ideas)]
    for n, hub in enumerate(hubs):
        pos[hub["id"]] = (w * (0.66 - n * 0.3), h * 0.5)
    for i in ideas:
        if i["id"] in pos:
            continue
        seed = int(hashlib.md5(i["id"].encode()).hexdigest(), 16)
        if i.get("parent") in pos:
            cx, cy = pos[i["parent"]]
            a = (seed % 360) * math.pi / 180
            r = 50 + (seed >> 9) % 90
            pos[i["id"]] = (cx + math.cos(a) * r * 1.25, cy + math.sin(a) * r * 1.1)
        else:
            pos[i["id"]] = (20 + (seed % 1000) / 1000 * (w * 0.36), 24 + ((seed >> 12) % 1000) / 1000 * (h - 48))
    lines, stars = [], []
    for i in ideas:
        x, y = pos[i["id"]]
        if i.get("parent") in pos:
            px, py = pos[i["parent"]]
            lines.append(f'<line x1="{px:.0f}" y1="{py:.0f}" x2="{x:.0f}" y2="{y:.0f}"/>')
        r = 13 if i in hubs else min(4 + len(i["path"]) * 0.9, 9)
        col = STATUS.get(i["status"], STATUS["spark"])[1]
        stars.append(f'<a href="ideas.html#{e(i["id"])}"><circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="{col}"><title>{e(i["title"])}</title></circle></a>')
    labels = "".join(
        f'<text x="{pos[hub["id"]][0]:.0f}" y="{pos[hub["id"]][1] + 34:.0f}" text-anchor="middle">{e(hub["title"])}</text>'
        for hub in hubs
    )
    return f'<svg class="stars" viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid slice" role="group" aria-label="A star map of my ideas"><g class="ties">{"".join(lines)}</g>{"".join(stars)}{labels}</svg>'


def excerpt(text, limit=150):
    text = " ".join(html.unescape(re.sub("<[^>]+>", "", text)).split())
    if len(text) <= limit:
        return text
    # Whole sentences when they fit, otherwise cut at a word.
    whole = [m.end() for m in re.finditer(r"[.?!](?= )", text[:limit + 1])]
    if whole and whole[-1] >= 40:
        return text[:whole[-1]]
    return text[:limit].rsplit(" ", 1)[0].rstrip(",;:.–—") + "…"


def pieces(ess, wk):
    """Everything there is to read or watch, newest first."""
    out = []
    for x in ess:
        slug = x["slug"][:-5]
        pic = f"images/essays/{slug}.svg"
        out.append({
            "url": "essays/" + x["slug"], "title": re.sub("<[^>]+>", "", x["title"]), "topic": x.get("topic", "Notes"),
            "when": x["meta"].split("·")[0].strip(), "sort": x.get("date", ""),
            "excerpt": x.get("summary") or excerpt(re.search(r"<p>(.*?)</p>", x["body"], re.S).group(1)),
            "image": pic if (ROOT / pic).exists() else "", "video": "", "article": True, "order": 0,
            "content": x["body"],
        })
    for w in wk:
        for b in w["blocks"]:
            video = b.get("video") or ""
            image = b.get("image") or ""
            script = w.get("kind") == "script"
            out.append({
                "url": f"works/{w['id']}/{b['id']}.html", "title": b.get("title", ""),
                "topic": w.get("topic") or TOPICS.get(w["id"]) or ("Stories" if script else "Notes"),
                "when": datetime.date.fromisoformat(b["published"]).strftime("%-d %b %Y"), "sort": b["published"],
                "excerpt": b.get("caption", "") if script else excerpt(b.get("body", "")),
                "image": f"works/{w['id']}/{image}" if image else "",
                "video": f"works/{w['id']}/{video}" if video else "", "article": not (script and video),
                "order": -b.get("position", 0),
                # feed readers have no style for scripts, so their line breaks go in the text
                "content": block_text(w, b).replace("\n", "<br>\n") if script else block_text(w, b),
            })
    return sorted(out, key=lambda p: (p["sort"], p["order"]), reverse=True)


def card(p, up="", cls="", level=3):
    pic = f'<img src="{up}{e(p["image"])}" alt="" loading="lazy">' if p["image"] else f'<span class="blank" aria-hidden="true">{e(p["title"])}</span>'
    play = '<span class="play" aria-hidden="true"></span>' if p["video"] else ""
    kind = ("Video · " if p["video"] else "") + p["topic"]
    return f"""<article class="card {cls}" data-topic="{e(p['topic'])}"><a href="{up}{e(p['url'])}">
<div class="pic">{pic}{play}</div>
<div class="words"><p class="kind">{e(kind)} <span>· {e(p['when'])}</span></p><h{level}>{e(p['title'])}</h{level}><p class="excerpt">{e(p['excerpt'])}</p></div>
</a></article>"""


def projects(by_id):
    """The curated list, plus any idea with a repository that nobody has placed yet."""
    listed = json.loads((ROOT / "data/projects.json").read_text())
    groups = [(g["title"], [(by_id[p["id"]], p) for p in g["projects"] if p["id"] in by_id]) for g in listed["groups"]]
    seen = {p["id"] for g in listed["groups"] for p in g["projects"]} | set(listed["hidden"])
    new = [(i, {"text": excerpt(i.get("summary") or "")}) for i in by_id.values()
           if i["id"] not in seen and any("github.com/" in l["url"] for l in i.get("links") or [])]
    if new:
        groups.append(("More", new))
    return groups


def project_row(i, p):
    links = "".join(
        f'<a href="{e(l["url"])}">{"Code" if "github.com/" in l["url"] else "Open"}<span class="sr"> {e(p.get("title") or i["title"])}</span></a>'
        for l in sorted(i.get("links") or [], key=lambda l: "github.com/" in l["url"]) if l["url"].startswith("https://"))
    st, col = STATUS.get(i["status"], STATUS["spark"])
    return f"""<li><div><h3>{e(p.get('title') or i['title'])}</h3><p>{e(p['text'])}</p></div>
<span class="state"><i class="dot" style="background:{col}"></i>{st}</span><span class="links">{links}</span></li>"""


def home(ideas, by_id, all_pieces):
    counts = {s: sum(1 for i in ideas if i["status"] == s) for s in STATUS}
    first, rest = all_pieces[0], all_pieces[1:4]
    featured = [r for _, rows in projects(by_id) for r in rows if r[1].get("home")]
    films = [p for p in all_pieces[4:] if p["video"]][:3]  # the ones Latest doesn't show already
    body = f"""
<section class="hello">
<h1>I'm Nikhil. I ask why, and then I build.</h1>
<p class="lede">Most of what I do circles one question: does an economy need money? I work on it through essays, a book, a grocery store, small apps and a lot of journaling.</p>
</section>

<section id="writing">
<div class="top"><h2>Latest</h2><a href="writing.html">All writing →</a></div>
<div class="latest">{card(first, cls="big")}<div class="side">{"".join(card(p, cls="row") for p in rest)}</div></div>
</section>
{f'<section><div class="top"><h2>Videos</h2><a href="videos.html">All videos →</a></div><div class="cards">{"".join(card(p) for p in films)}</div></section>' if films else ""}
<section>
<div class="top"><h2>Play</h2><a href="play.html">All games →</a></div>
{game_card(games()[0])}
</section>

<section>
<div class="sky"><div>
<h2>{len(ideas)} ideas, one map</h2>
<p>Every star is an idea of mine, from first spark to done, parked or dead end. Tap one to see its path so far.</p>
<p class="small">{counts['building']} being built · {counts['exploring']} being explored · {counts['shipped']} done</p>
<a class="btn" href="ideas.html">Browse the ideas</a>
</div>
{sky(ideas)}
</div></section>

<section>
<div class="top"><h2>Projects</h2><a href="projects.html">All projects and code →</a></div>
<ul class="projects">{"".join(project_row(i, p) for i, p in featured)}</ul>
</section>

<section class="about" id="about">
<h2>About me</h2>
<div><p>I live in Munich. By day I work where energy meets software; the rest of the time I build my own things. I became a dad in January 2026.</p>
<p>I think out loud into a voice recorder, journal it, and turn what holds up into books, apps and experiments. zanynik is my name on the internet, and most of my work is open source.</p>
<blockquote>"Ask why? And don't stop at understanding. Ask more whys, to see if there's a way to make life easy for all."</blockquote>
<p class="links"><a href="https://github.com/zanynik">GitHub</a><a href="https://zanynik.github.io/book/">The book</a><a href="https://slowclaw.social">slowclaw.social</a></p></div>
</section>
"""
    return page("index.html", "Nikhil · zanynik", "Nikhil (zanynik): ideas, projects and writing on an economy without money, AI and building things.", body)


def writing_page(all_pieces, wk):
    arts = [p for p in all_pieces if p["article"]]
    topics = sorted({p["topic"] for p in arts}, key=lambda t: (-sum(p["topic"] == t for p in arts), t))
    chips = "".join(f'<button type="button" data-show="{e(t)}" aria-pressed="false">{e(t)}</button>' for t in topics)
    series = "".join(f'<li><a href="works/{e(w["id"])}.html"><b>{e(w["title"])}</b><span>{e(w.get("summary", ""))}</span></a></li>' for w in wk if len(w["blocks"]) > 1)
    body = f"""
<section class="head">
<h1>Writing</h1>
<p class="lede">Short essays, newest first. Each one is a chain of whys that didn't stop.</p>
<div class="chips" hidden><button type="button" data-show="" aria-pressed="true">All</button>{chips}</div>
<div class="cards">{"".join(card(p, level=2) for p in arts)}</div>
</section>
<section>
<h2>Longer reads</h2>
<ul class="series"><li><a href="https://zanynik.github.io/book/"><b>Zero Profit, a book in progress</b><span>From a grocery store to a village without money, and what humans might become there.</span></a></li>{series}</ul>
</section>
<script>
const chips=document.querySelector('.chips'),all=[...chips.children];chips.hidden=false;
chips.addEventListener('click',ev=>{{const b=ev.target.closest('button');if(!b)return;
all.forEach(x=>x.setAttribute('aria-pressed',x===b));
document.querySelectorAll('.cards .card').forEach(c=>c.hidden=!!b.dataset.show&&c.dataset.topic!==b.dataset.show)}});
</script>
"""
    return page("writing.html", "Writing · zanynik", "Essays by Nikhil (zanynik) on economy, AI, mind and society.", body)


def videos_page(films):
    body = f"""
<section class="head">
<h1>Videos</h1>
<p class="lede">Short films made from my scenes and essays, newest first.</p>
<div class="cards">{"".join(card(p, level=2) for p in films)}</div>
</section>
"""
    return page("videos.html", "Videos · zanynik", "Short films by Nikhil (zanynik).", body)


def projects_page(by_id):
    groups = "".join(
        f'<section><h2>{e(t)}</h2><ul class="projects">{"".join(project_row(i, p) for i, p in rows)}</ul></section>'
        for t, rows in projects(by_id) if rows)
    body = f"""
<section class="head">
<h1>Projects</h1>
<p class="lede">Things I've built or am building. The code is open, and there is more on <a href="https://github.com/zanynik">my GitHub</a>.</p>
</section>
{groups}
"""
    return page("projects.html", "Projects · zanynik", "Apps, tools and experiments by Nikhil (zanynik), with their code.", body)


def games():
    return json.loads((ROOT / "data/games.json").read_text())


def game_card(g):
    """The picture and the button both open the game."""
    source = g.get("from")
    return f"""<article class="game">
<a class="pic" href="{e(g['path'])}" aria-label="Play {e(g['title'])}"><img src="{e(g['cover'])}" alt=""></a>
<div><h2>{e(g['title'])}</h2><p>{e(g['summary'])}</p><p class="small">{e(g['note'])}{f' It grew out of <a href="{e(source["url"])}">{e(source["title"])}</a>.' if source else ""}</p>
<a class="go" href="{e(g['path'])}">Play</a></div>
</article>"""


def play_page(all_games):
    body = f"""<section class="head">
<h1>Play</h1>
<p class="lede">Games that grow out of the ideas on this site.</p>
</section>
{"".join(game_card(g) for g in all_games)}"""
    return page("play.html", "Play · zanynik", "Browser games by Nikhil (zanynik), made from the ideas on this site.", body)


def idea_card(i):
    st, col = STATUS.get(i["status"], STATUS["spark"])
    links = "".join(f'<a href="{e(l["url"])}">{e(l.get("label") or "Link")} ↗</a>' for l in (i.get("links") or []) if l["url"].startswith("https://"))
    path = "".join(
        f'<li><time>{month(j["at"])}</time> <span class="step {t}">{STEP.get(t, t)}</span> {e(j["text"])}</li>'
        for j, t in reversed(i["path"])
    )
    trail = "".join(f'<i class="{t}"></i>' for _, t in i["path"][-20:])
    return f"""<article class="idea" id="{e(i['id'])}">
<header><span class="dot" style="background:{col}"></span><h3>{e(i['title'])}</h3></header>
<p class="meta">{e(i.get('kind') or '')} · {st} · since {month(i['created'])}</p>
<p>{e(i.get('summary') or '')}</p>
{f'<p class="links">{links}</p>' if links else ''}
{f'<details><summary><span class="trail">{trail}</span>{len(i["path"])} {"step" if len(i["path"]) == 1 else "steps"} so far</summary><ol class="path">{path}</ol></details>' if i['path'] else ''}
</article>"""


def ideas_page(ideas, by_id):
    kids = {}
    for i in ideas:
        if i.get("parent") in by_id:
            kids.setdefault(i["parent"], []).append(i)
    rank = lambda i: (ORDER.index(i["status"]) if i["status"] in ORDER else 9, -i["updated"])
    hubs = [i for i in ideas if i["id"] in kids and not i.get("parent")]
    rest = [i for i in ideas if i["id"] not in kids and not (i.get("parent") in by_id)]
    groups = {}
    for i in rest:
        groups.setdefault(i.get("kind") or "Other", []).append(i)
    legend = "".join(f'<span><i class="dot" style="background:{c}"></i>{l}</span>' for l, c in STATUS.values())
    hub_html = "".join(
        f"""<section class="hub"><div class="hubtop">{idea_card(h)}</div>
<div class="grid">{"".join(idea_card(k) for k in sorted(kids[h["id"]], key=rank))}</div></section>"""
        for h in hubs
    )
    group_html = "".join(
        f'<section class="group"><h2>{e(k)}</h2><div class="grid">{"".join(idea_card(i) for i in sorted(v, key=rank))}</div></section>'
        for k, v in sorted(groups.items(), key=lambda kv: -len(kv[1]))
    )
    updated = max(i["updated"] for i in ideas)
    body = f"""
<section class="head">
<h1>Ideas</h1>
<p class="lede">Every idea I have, and where each one stands. The ones I tested and dropped stay here too: a dead end is also a lesson, and it stops me walking the same path twice. Open any idea to see its path.</p>
<p class="legend">{legend}</p>
<p class="small">{len(ideas)} ideas · updated {month(updated)} · kept in my <a href="https://github.com/zanynik/book/tree/main/atlas">idea atlas</a>, which is fed by my journal.</p>
</section>
{hub_html}
{group_html}
"""
    return page("ideas.html", "Ideas · zanynik", "Every idea and project Nikhil (zanynik) is working on, with where each stands and what has been tried.", body)


def keep_reading(url, all_pieces):
    others = [p for p in all_pieces if p["url"] != url][:3]
    up = "../" * url.count("/")
    return f'<section class="next"><h2>Keep reading</h2><div class="cards">{"".join(card(p, up) for p in others)}</div></section>'


def essay_page(x, all_pieces):
    path = "essays/" + x["slug"]
    pic = f"images/essays/{x['slug'][:-5]}.svg"
    title = re.sub("<[^>]+>", "", x["title"])
    body = f"""<article class="essay">
<a class="back" href="../writing.html">← Writing</a>
<p class="kind">{x['topic']}</p>
<h1>{x['title']}</h1>
<p class="meta">{x['meta']}</p>
{f'<div class="pic"><img src="../{pic}" alt=""></div>' if (ROOT / pic).exists() else ''}
{x['body']}
</article>
{keep_reading(path, all_pieces)}"""
    return page(path, f"{title} · zanynik", title, body, "writing.html")


def works():
    """Read the published works. A block without a "published" date gets today's, written back to its file."""
    out = []
    for f in sorted((ROOT / "data/works").glob("*.json")):
        w = json.loads(f.read_text())
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,80}", w.get("id", "")):
            continue
        blocks = [b for b in w.get("blocks", []) if re.fullmatch(r"[A-Za-z0-9][\w-]{0,80}", b.get("id", ""))]
        if any(not b.get("published") for b in blocks):
            for b in blocks:
                b["published"] = b.get("published") or datetime.datetime.now(datetime.timezone.utc).date().isoformat()
            f.write_text(json.dumps(w, ensure_ascii=False, indent=2) + "\n")
        for b in blocks:
            if not re.fullmatch(r"[\w-]+\.(png|jpg)", b.get("image") or ""):
                b["image"] = ""
            if not re.fullmatch(r"[\w-]+\.mp4", b.get("video") or ""):
                b["video"] = ""
            if not re.fullmatch(r"[\w-]+\.(png|jpg)", b.get("poster") or ""):
                b["poster"] = ""
            # The agent's captions name the picture's format first; readers don't need that.
            b["caption"] = re.sub(r"^(Quote card|Storyboard frame|Storyboard): (.)", lambda m: m[2].upper(), b.get("caption") or "")
        w["blocks"] = sorted(blocks, key=lambda b: b.get("position", 0))
        out.append(w)
    return out


def block_media(b, folder):
    if b["video"]:
        # The poster is a frame of the film, so the player has the film's shape before it loads.
        poster = b["poster"] or b["image"]
        shown = f' poster="{folder}{e(poster)}"' if poster else ""
        return f'<figure><video src="{folder}{e(b["video"])}"{shown} controls playsinline preload="none"></video></figure>'
    if b["image"]:
        return (f'<figure><div class="pic"><img src="{folder}{e(b["image"])}" alt="{e(b["caption"])}"></div>'
                f'<figcaption>{e(b["caption"])}</figcaption></figure>')
    return ""


def block_text(w, b):
    if w.get("kind") == "script":
        return f'<div class="block-text script">{e(b.get("body", ""))}</div>'
    paras = re.split(r"\n\s*\n", b.get("body", "").strip())
    return '<div class="block-text">' + "".join(f"<p>{e(p)}</p>" for p in paras) + "</div>"


def block_page(w, b, all_pieces):
    """One piece on a page of its own: what the cards link to."""
    path = f"works/{w['id']}/{b['id']}.html"
    p = next(p for p in all_pieces if p["url"] == path)
    tab, label = ("writing.html", "Writing") if p["article"] else ("videos.html", "Videos")
    many = len(w["blocks"]) > 1
    body = f"""<article class="essay work">
<a class="back" href="../../{tab}">← {label}</a>
<p class="kind">{e(p['topic'])}</p>
<h1>{e(b.get('title', ''))}</h1>
<p class="meta">{e(p['when'])}{f' · part of <a href="../{e(w["id"])}.html">{e(w["title"])}</a>' if many else ''}</p>
{block_media(b, "")}
{block_text(w, b)}
</article>
{keep_reading(path, all_pieces)}"""
    return page(path, f"{b.get('title', '')} · zanynik", p["excerpt"] or b.get("title", ""), body, tab)


def work_page(w):
    """The whole work on one page, in order. slowclaw links here with #<block id>."""
    blocks = "".join(f"""<section class="block" id="{e(b['id'])}">
<h2>{e(b.get('title', ''))}</h2>
{block_media(b, w["id"] + "/")}
{block_text(w, b)}
</section>""" for b in w["blocks"])
    tab, label = ("writing.html", "Writing") if any(not b["video"] for b in w["blocks"]) else ("videos.html", "Videos")
    body = f"""<article class="essay work">
<a class="back" href="../{tab}">← {label}</a>
<p class="kind">Collection</p>
<h1>{e(w.get('title', ''))}</h1>
<p class="meta">{e(w.get('summary', ''))}</p>
{blocks}
</article>"""
    return page("works/" + w["id"] + ".html", f"{w.get('title', '')} · zanynik", w.get("summary", "") or w.get("title", ""), body, tab)


def full_date(p):
    """The day a piece came out, when it is known to the day."""
    return p["sort"] if re.fullmatch(r"\d{4}-\d\d-\d\d", p["sort"]) else ""


def feed(all_pieces):
    """RSS 2.0 with the full text, so pieces can be read in a feed reader."""
    def absolute(p):
        base = address(p["url"])
        return re.sub(r'(href|src)="([^"]*)"', lambda m: f'{m[1]}="{e(urllib.parse.urljoin(base, html.unescape(m[2])))}"', p["content"])

    # Days are the author's, in Bangkok: midnight UTC could still lie ahead when a piece comes out.
    stamp = lambda day: datetime.date.fromisoformat(day).strftime("%a, %d %b %Y") + " 00:00:00 +0700"
    items = []
    for p in all_pieces:
        lead = ""
        if p["video"]:
            lead = f'<p><a href="{e(address(p["url"]))}">Watch the film</a></p>'
        elif p["image"]:
            lead = f'<p><img src="{e(address(p["image"]))}" alt=""></p>'
        film = f'\n<enclosure url="{e(address(p["video"]))}" length="{(ROOT / p["video"]).stat().st_size}" type="video/mp4"/>' if p["video"] and (ROOT / p["video"]).exists() else ""
        date = f"\n<pubDate>{stamp(full_date(p))}</pubDate>" if full_date(p) else ""
        items.append(f"""<item>
<title>{e(p['title'])}</title>
<link>{e(address(p['url']))}</link>
<guid>{e(address(p['url']))}</guid>{date}
<category>{e(p['topic'])}</category>
<description>{e(p['excerpt'])}</description>
<content:encoded>{e(lead + absolute(p))}</content:encoded>{film}
</item>""")
    newest = max((full_date(p) for p in all_pieces), default="")
    text = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>zanynik</title>
<link>{SITE}/</link>
<description>Essays and short films by Nikhil (zanynik) on economy, AI, mind and society.</description>
<language>en</language>
<atom:link href="{SITE}/feed.xml" rel="self" type="application/rss+xml"/>{f"{chr(10)}<lastBuildDate>{stamp(newest)}</lastBuildDate>" if newest else ""}
{chr(10).join(items)}
</channel>
</rss>
"""
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)  # not allowed in XML


def sitemap(paths, all_pieces):
    dates = {p["url"]: full_date(p) for p in all_pieces}
    urls = "".join(f"<url><loc>{e(address(path))}</loc>{f'<lastmod>{dates[path]}</lastmod>' if dates.get(path) else ''}</url>\n" for path in paths)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n'


def redirect(to):
    return f'<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url={to}"><link rel="canonical" href="{SITE}/{to}"><title>Moved</title><p>This page moved to <a href="{to}">{to}</a>.</p>\n'


def main():
    global HAS_VIDEOS
    ideas, by_id = load()
    ess, wk = essays(), works()
    found = pieces(ess, wk)
    films = [p for p in found if p["video"]]
    HAS_VIDEOS = bool(films)
    out = {
        "index.html": home(ideas, by_id, found),
        "writing.html": writing_page(found, wk),
        "play.html": play_page(games()),
        "projects.html": projects_page(by_id),
        "ideas.html": ideas_page(ideas, by_id),
    }
    if films:
        out["videos.html"] = videos_page(films)
    for x in ess:
        out["essays/" + x["slug"]] = essay_page(x, found)
    for w in wk:
        out[f"works/{w['id']}.html"] = work_page(w)
        for b in w["blocks"]:
            out[f"works/{w['id']}/{b['id']}.html"] = block_page(w, b, found)
    pages = len(out)
    out["sitemap.xml"] = sitemap(list(out) + [g["path"] for g in games()], found)
    out["feed.xml"] = feed(found)
    out["robots.txt"] = f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n"
    for old, new in [("about.html", "index.html#about"), ("now.html", "projects.html"), ("archive.html", "writing.html")]:
        out[old] = redirect(new)
    # A piece that was taken out of the sources must not stay online.
    for f in [ROOT / "videos.html", *(ROOT / "essays").glob("*.html"), *(ROOT / "works").rglob("*.html")]:
        if f.relative_to(ROOT).as_posix() not in out:
            f.unlink(missing_ok=True)
    for path, text in out.items():
        (ROOT / path).parent.mkdir(parents=True, exist_ok=True)
        (ROOT / path).write_text(text)
    print(f"built: {pages} pages, {len(ideas)} ideas, {len(found)} pieces, {len(films)} of them videos")


if __name__ == "__main__":
    main()
