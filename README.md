# zanynik.com

Personal website for Nikhil — built entirely from his raw notes and voice memo
transcripts (2023–2026).

## Structure

```
index.html          Home — hero, essays, themes
archive.html        Searchable archive of 264 voice memo transcripts
now.html            /now page
about.html          About
essays/             Six curated essays distilled from the notes
data/transcripts.js Archive index (title, date, excerpt, word count)
transcripts/        Full plain-text transcripts by year/month
style.css           Warm editorial theme, light/dark
main.js             Theme toggle, stats, archive search & modal
```

## Run locally

It's a plain static site — just open `index.html` in a browser, or:

```bash
python3 -m http.server 8000
# → http://localhost:8000
```

## Deploy

Push to GitHub → repo Settings → Pages → deploy from `main` branch, root.
Add `CNAME` file with `zanynik.com` (already included).

## Data provenance

- 31 raw notes + 266 voice memo transcripts exported from Google Drive
- Transcripts were whisper-generated locally (see frontmatter in source .md)
- Secrets accidentally present in source notes (API keys) were removed and
  must be rotated by the owner.
