# zanynik.com

Nikhil's home on the internet: who I am, what I'm building, every idea I'm
working on, and my writing.

## Pages

- `index.html`: home: intro, the latest pieces, the idea map, projects, about.
- `writing.html`: every article, newest first, by topic. Each has a page in `essays/` or `works/`.
- `videos.html`: every film. The page and its tab appear with the first published one.
- `ideas.html`: every public idea from my idea atlas, with where it stands and its path so far.
- `play.html`: browser games. Each one lives in its own folder in `play/`.
- `projects.html`: what I've built, with links to the code.
- `feed.xml`: RSS feed with the full text of every piece. `sitemap.xml` and `robots.txt`: for search engines.
- `about.html`, `now.html`, `archive.html`: forward to the new pages.

## Editing

Everything above is generated. Edit the sources and run `python3 build.py` (standard library only).
The home, Writing and Videos pages, the feed and the sitemap pick up new pieces by themselves, and
the page of a piece removed from the sources is deleted.

- `src/essays/*.html`: essay bodies; the first lines hold tag, topic, date (for sorting), title,
  meta and, if the opening doesn't work as a teaser, summary.
- `images/essays/`: a 960×470 picture for each essay, with the essay's name.
- `data/works/*.json`: published works, written by slowclaw's works agent. Each block has `id`,
  `position`, `title`, `body`, `caption`, `published` (a date; today's is filled in when missing),
  and optionally `image`, `video` and `poster` (a frame of the film), file names in
  `works/<work id>/`. A work can set `topic`.
- `data/games.json`: the Play page; the first game is also on the home page.
- `play/empty-pockets/`: an island adventure, plain JavaScript with [three.js](https://threejs.org) in `lib/`.
  `world.js` is the island, `people.js` who lives there and what they say, `game.js` the rules,
  `audio.js` the sound. Run `python3 -m http.server` and open `/play/empty-pockets/`.
- `data/projects.json`: the Projects page. `home` puts a project on the home page. An idea with a
  repository that isn't listed shows up under "More".
- `data/ideas.json`, `data/journal.json`: the public part of the idea atlas
  (ideas and their history). Ask Claude to refresh them from the atlas.
- `build.py`: page layout; `style.css`: the look.

GitHub Pages serves the `main` branch as it is; `CNAME` points zanynik.com here.

## Keep out

Ideas and projects are public. Sensitive personal details are not: health,
documents, money, home address, and work that belongs to an employer.
