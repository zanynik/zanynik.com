# zanynik.com

Nikhil's home on the internet: who I am, what I'm building, every idea I'm
working on, and my writing.

## Pages

- `index.html`: home: intro, what I'm building now, writing, about.
- `ideas.html`: every public idea from my idea atlas, with where it stands and its path so far.
- `essays/`: short essays.
- `about.html`, `now.html`, `archive.html`: forward to the new pages.

## Editing

Everything above is generated. Edit the sources and run `python3 build.py` (standard library only):

- `src/essays/*.html`: essay bodies; the first lines hold tag, title and meta.
- `data/ideas.json`, `data/journal.json`: the public part of the idea atlas
  (ideas and their history). Ask Claude to refresh them from the atlas.
- `build.py`: page layout; `style.css`: the look.

GitHub Pages serves the `main` branch as it is; `CNAME` points zanynik.com here.

## Keep out

Ideas and projects are public. Sensitive personal details are not: health,
documents, money, home address, and work that belongs to an employer.
