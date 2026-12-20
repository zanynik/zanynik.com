"""Build zanynik.com from src/ and data/.

    python3 build.py

Writes index.html, ideas.html, essays/*.html and the redirect pages at the
repository root, which GitHub Pages serves as they are.

- src/essays/*.html   essay bodies; the first lines hold tag, title and meta.
- data/ideas.json     public ideas, exported from the idea atlas.
- data/journal.json   public history entries for those ideas.
- data/works/*.json   published works (a script, an essay…): the blocks approved in slowclaw's Feed.
                      Pictures sit next to the pages in works/<work id>/. Written by the works agent.
"""
import datetime
import hashlib
import html
import json
import math
import pathlib
import re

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

e = html.escape


def month(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).strftime("%b %Y")


def page(path, title, desc, body, sky=""):
    depth = path.count("/")
    up = "../" * depth
    nav = "".join(
        f'<a href="{up}{href}"{" aria-current=page" if path == href else ""}>{label}</a>'
        for href, label in [("index.html", "Home"), ("ideas.html", "Ideas"), ("index.html#writing", "Writing")]
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='22' fill='%23ff5b4a'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{up}style.css">
</head>
<body>
<header class="bar{' on-sky' if sky else ''}"><div class="wrap"><a class="me" href="{up}index.html">zanynik</a><nav>{nav}</nav></div></header>
{sky}
<main class="wrap">
{body}
</main>
<footer><div class="wrap">
<span>Nikhil · zanynik</span>
<a href="https://github.com/zanynik">GitHub</a>
<a href="https://zanynik.github.io/book/">The book</a>
<a href="https://slowclaw.social">slowclaw.social</a>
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
    order = ["ask-why.html", "a-vision-for-a-fearless-economy.html", "on-building-a-second-brain.html",
             "ai-as-a-neutral-party.html", "meditation-and-the-ego.html", "the-playbook-of-feelings.html"]
    return sorted(out, key=lambda x: order.index(x["slug"]) if x["slug"] in order else 99)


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
    return f'<svg class="stars" viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A star map of my ideas"><g class="ties">{"".join(lines)}</g>{"".join(stars)}{labels}</svg>'


def home(ideas, by_id, ess):
    counts = {s: sum(1 for i in ideas if i["status"] == s) for s in STATUS}
    moving = counts["building"] + counts["exploring"]
    mw = by_id.get("moneyless-world")
    arts = sorted((i for i in ideas if i.get("parent") == "moneyless-world"), key=lambda i: ORDER.index(i["status"]))
    hero = f"""<section class="sky"><div class="wrap hero">
<div class="intro">
<h1>I'm Nikhil. I ask why, and then I build.</h1>
<p>zanynik is my name on the internet. Most of what I do circles one question: does an economy need money? I work on it as a book, a grocery store, small apps and a lot of journaling. Everything here is open.</p>
<p class="cta"><a class="btn" href="ideas.html">See all {len(ideas)} ideas</a><a class="btn ghost" href="https://zanynik.github.io/book/">Read the book</a></p>
<p class="small">{moving} ideas in motion · {counts['shipped']} done · {counts['parked']} parked</p>
</div>
{sky(ideas)}
</div></section>"""
    links = lambda i: "".join(f'<a href="{e(l["url"])}">{e(l.get("label") or "Link")}</a>' for l in (i.get("links") or []) if l["url"].startswith("https://"))
    now = [
        ("App", "slowclaw.social", "The one app I journal into. I talk, it writes it down on the phone, sorts it into spaces, and grows the parts worth keeping into a living book. Next: let those journals feed my idea map.", by_id.get("slowclaw")),
        ("Tool", "Idea atlas", "A star map of every idea I have, fed by my journal. Each step is marked as progress, a lesson or a dead end, so I don't walk a tested path twice. The Ideas page here is its public side.", by_id.get("atlas")),
    ]
    body = f"""
<section class="now">
<h2>What I'm building now</h2>
<div class="cols">
<article class="lead">
<p class="kind">The big project</p>
<h3>{e(mw["title"]) if mw else "The Moneyless World"}</h3>
<p>An economy where money doesn't have to exist, shown and built a piece at a time. Each piece is something you can read, watch, play or use.</p>
<ul class="arts">{"".join(f'<li><span class="dot" style="background:{STATUS[a["status"]][1]}"></span><a href="ideas.html#{e(a["id"])}">{e(a["title"])}</a> <small>{e(a.get("kind") or "")} · {STATUS[a["status"]][0]}</small></li>' for a in arts if a["status"] in ("building", "exploring", "spark"))}</ul>
<p class="more"><a href="ideas.html#moneyless-world">All {len(arts)} pieces, with what each has been through →</a></p>
</article>
{"".join(f'<article><p class="kind">{k}</p><h3>{t}</h3><p>{d}</p><p class="links">{links(i) if i else ""}</p></article>' for k, t, d, i in now)}
</div>
</section>

<section id="writing">
<h2>Writing</h2>
<p class="lede">Short essays. Each one is a chain of whys that didn't stop.</p>
<ul class="essays">{"".join(f'<li><a href="essays/{x["slug"]}"><b>{x["title"]}</b></a><small>{x["tag"]}</small></li>' for x in ess)}</ul>
</section>

<section class="about" id="about">
<h2>About me</h2>
<p>I live in Munich. By day I work where energy meets software; the rest of the time I build my own things. I became a dad in January 2026.</p>
<blockquote>"Ask why? And don't stop at understanding. Ask more whys, to see if there's a way to make life easy for all. Catch yourself if you find yourself justifying existing ways."</blockquote>
<p>That note is the closest thing I have to a manifesto. I think out loud into a voice recorder, journal it, and turn what holds up into books, apps and experiments. Most of my work is open source on <a href="https://github.com/zanynik">GitHub</a>.</p>
</section>
"""
    return page("index.html", "Nikhil · zanynik", "Nikhil (zanynik): ideas, projects and writing on an economy without money, AI and building things.", body, hero)


def idea_card(i, kids_of):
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
        f"""<section class="hub"><div class="hubtop">{idea_card(h, kids)}</div>
<div class="grid">{"".join(idea_card(k, kids) for k in sorted(kids[h["id"]], key=rank))}</div></section>"""
        for h in hubs
    )
    group_html = "".join(
        f'<section class="group"><h2>{e(k)}</h2><div class="grid">{"".join(idea_card(i, kids) for i in sorted(v, key=rank))}</div></section>'
        for k, v in sorted(groups.items(), key=lambda kv: -len(kv[1]))
    )
    updated = max(i["updated"] for i in ideas)
    body = f"""
<section class="ideas-head">
<h1>Ideas</h1>
<p class="lede">Every idea I have, and where each one stands. The ones I tested and dropped stay here too: a dead end is also a lesson, and it stops me walking the same path twice. Open any idea to see its path.</p>
<p class="legend">{legend}</p>
<p class="small">{len(ideas)} ideas · updated {month(updated)} · kept in my <a href="https://github.com/zanynik/book/tree/main/atlas">idea atlas</a>, which is fed by my journal.</p>
</section>
{hub_html}
{group_html}
"""
    return page("ideas.html", "Ideas · zanynik", "Every idea and project Nikhil (zanynik) is working on, with where each stands and what has been tried.", body)


def essay_page(x):
    body = f"""<article class="essay">
<a class="back" href="../index.html#writing">← Writing</a>
<p class="kind">{x['tag']}</p>
<h1>{x['title']}</h1>
<p class="meta">{x['meta']}</p>
{x['body']}
</article>"""
    return page("essays/" + x["slug"], f"{re.sub('<[^>]+>', '', x['title'])} · zanynik", re.sub("<[^>]+>", "", x["title"]), body)


def works():
    out = []
    for f in sorted((ROOT / "data/works").glob("*.json")):
        w = json.loads(f.read_text())
        if re.fullmatch(r"[a-z0-9][a-z0-9-]{0,80}", w.get("id", "")):
            out.append(w)
    return out


def work_page(w):
    script = w.get("kind") == "script"
    blocks = []
    for b in sorted(w.get("blocks", []), key=lambda b: b.get("position", 0)):
        img = b.get("image") or ""
        pic = (f'<figure><img src="{e(w["id"])}/{e(img)}" alt="{e(b.get("caption", ""))}" loading="lazy">'
               f'<figcaption>{e(b.get("caption", ""))}</figcaption></figure>') if re.fullmatch(r"[\w-]+\.(png|jpg)", img) else ""
        blocks.append(f"""<section class="block" id="{e(b.get('id', ''))}">
<h2>{e(b.get('title', ''))}</h2>
{pic}
<div class="block-text{' script' if script else ''}">{e(b.get('body', ''))}</div>
</section>""")
    body = f"""<article class="essay work">
<p class="kind">{e(w.get('kind', 'work').capitalize())}</p>
<h1>{e(w.get('title', ''))}</h1>
<p class="meta">{e(w.get('summary', ''))}</p>
{''.join(blocks)}
<p class="meta">Grows from my journal: each piece is added here when I approve it.</p>
</article>"""
    return page("works/" + w["id"] + ".html", f"{w.get('title', '')} · zanynik", w.get("summary", "") or w.get("title", ""), body)


def redirect(to):
    return f'<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url={to}"><link rel="canonical" href="{SITE}/{to}"><title>Moved</title><p>This page moved to <a href="{to}">{to}</a>.</p>\n'


def main():
    ideas, by_id = load()
    ess = essays()
    (ROOT / "index.html").write_text(home(ideas, by_id, ess))
    (ROOT / "ideas.html").write_text(ideas_page(ideas, by_id))
    (ROOT / "essays").mkdir(exist_ok=True)
    for x in ess:
        (ROOT / "essays" / x["slug"]).write_text(essay_page(x))
    wk = works()
    for w in wk:
        (ROOT / "works").mkdir(exist_ok=True)
        (ROOT / "works" / (w["id"] + ".html")).write_text(work_page(w))
    for old, new in [("about.html", "index.html#about"), ("now.html", "index.html"), ("archive.html", "index.html#writing")]:
        (ROOT / old).write_text(redirect(new))
    print(f"built: home, {len(ideas)} ideas, {len(ess)} essays, {len(wk)} works")


if __name__ == "__main__":
    main()
