# Plato's Garden

**Utilitarian minimalist publication for essays in philosophy, politics, and the humanities.**

## Architecture & Security

- **Public Website (`dist/` → GitHub Pages):** Pure static HTML (`index.html`, `tags/`, `archive/`, `about/`, `essays/`, `rss.xml`, `sitemap.xml`). Contains **no login page, no studio page, and no admin links** anywhere (`404` if visited publicly).
- **Private Admin Studio (`admin/` → local only via `start-studio.cmd`):** Runs strictly on `127.0.0.1:4321` behind a `scrypt`-hashed password and signed `HttpOnly` session cookie (`.studio-auth.json`, excluded by `.gitignore`).

---

## Features

- **Clickable & Searchable Tags:** Essays use flexible comma-separated `tags:` frontmatter (`philosophy, solitude, ethics`). Tags filter live on the Home index, Archive, and the dedicated `/tags/` directory, and sync cleanly with `?tag=<slug>` URLs.
- **Utilitarian Typography & Reading Tools:** Set in `IBM Plex Sans`, `Newsreader`, and `IBM Plex Mono`, with Light/Dark modes, `A−`/`A+` text scaling, Focus mode, reading progress bar, and optional desktop margin sidenotes.
- **Private Admin Studio:** Create/edit/draft/delete essays, customize site titles/headers/navigation labels, adjust layout & palette tokens with a live iframe preview, and push directly to GitHub.

---

## Using the Private Admin Studio

1. Double-click **`start-studio.cmd`** (or run `node scripts/serve.mjs`).
2. On first launch, create your admin username and password at `/login`.
3. Inside `/studio/`, manage essays, tags, titles, headers, layout, and GitHub publishing.

To reset your local admin password via CLI:
```powershell
node scripts/admin-auth.mjs admin "your-new-password"
```

---

## Adding a Custom Domain Later (GitHub Pages)

1. In Studio → **Publish to GitHub**, enter your domain (e.g., `platosgarden.com`) under **Custom Domain** and update **Public Site URL** to `https://platosgarden.com`, then click **Save Domain Settings** and **Commit & Push to GitHub**. (`scripts/build.mjs` automatically creates `dist/CNAME`.)
2. At your domain registrar's DNS settings:
   - For a root domain (`platosgarden.com`): add `A` records pointing to `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, and `185.199.111.153`.
   - For a subdomain (`www.platosgarden.com` or `notes.yourdomain.com`): add a `CNAME` record pointing to `<your-github-username>.github.io`.
3. In GitHub **Settings → Pages → Custom domain**, enter the domain and enable **Enforce HTTPS**.

