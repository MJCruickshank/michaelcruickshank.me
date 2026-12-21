# michaelcruickshank.me

Personal site of Michael Cruickshank. Plain HTML, CSS and JavaScript: no build step, nothing to install.

## Pages

| File | What it is |
| --- | --- |
| `index.html` | Homepage. A scroll-driven 3D model of Heard Island (`js/home.js`, `css/home.css`) |
| `osint-geospatial.html` | OSINT and geospatial work, in two sections. The banner (`js/bridge.js`) is a wireframe of the Crimean Bridge that dissolves into a Sentinel-1 image on scroll |
| `fiction.html` | Novels and short stories |
| `anomaliya.html`, `particulate-matter.html` | Short story pages |
| `the-grey-zone.html` | Forwards the old address of Anomaliya to `anomaliya.html` |
| `bio.html` | Bio. The banner (`js/range.js`) is a procedural wireframe mountain range that dissolves into a waveform on scroll |
| `contact.html` | Email and social links |
| `404.html` | Shown by GitHub Pages for any missing address |

Shared styles are in `css/site.css`. Fiction pages use `<body class="fog">` for the light theme.
The file names match the addresses of the previous site (`/osint-geospatial`, `/fiction`, `/contact`,
`/the-grey-zone`, `/particulate-matter`), and GitHub Pages serves `name.html` at `/name`, so old links keep working.
The bio used to be the homepage; it is now `bio.html`.

The Anthropocene Analytics entry links to `files/Anthropocene-Analytics.pdf`, the Geomob Berlin presentation,
recompressed from 52 MB to 9.5 MB for the web.

## Before going live

- [ ] **PDF samples.** Download both PDFs from the old site into `s/` (names are in `s/PUT-PDFS-HERE.txt`).
      Do this before moving the domain: the old files disappear with the old site.
- [ ] **Copy.** The homepage subheading under your name is a draft.
- [ ] **Contact.** `contact.html` shows the email address and social links. The phone number from the old
      site was left out.

## Preview on your computer

The homepage loads its terrain data with `fetch`, which browsers block for files opened directly from disk.
Serve the folder instead:

    python3 -m http.server 8000

then open http://localhost:8000

## Deploy on GitHub Pages

1. Create a repository and push these files to its `main` branch, with `index.html` at the top level.
2. In the repository: Settings → Pages → Build and deployment → Source: "Deploy from a branch",
   branch `main`, folder `/ (root)`.
3. The site appears at `https://<user>.github.io/<repository>/` (or `https://<user>.github.io/` if the
   repository is named `<user>.github.io`).

The empty `.nojekyll` file tells GitHub Pages to serve the files as they are.

All links between pages are relative, so the site works at either address. The one exception is `404.html`,
which uses paths from the domain root, so it is only styled correctly once the site sits at the root of a domain.

### Custom domain (www.michaelcruickshank.me)

1. Settings → Pages → Custom domain: enter `www.michaelcruickshank.me`. GitHub adds a `CNAME` file to the repository.
2. At your DNS provider, point `www` at `<user>.github.io` with a CNAME record, and add the records GitHub
   lists for the bare domain if you want `michaelcruickshank.me` to work too.
3. Once the DNS check passes, tick "Enforce HTTPS".

Current record values and troubleshooting:
https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site

The domain currently points at Squarespace. Changing the DNS records is what switches the live site over.

## Changing the homepage sequence

Everything is near the top of `js/home.js`:

- `TIMING`: where on the scroll each effect starts and ends.
- `KEYS`: the camera path.
- `SHIPS`: the simulated vessel detections (position, heading, score). The shader draws exactly four; the comment there says what else to change for a different count.
- `EXAGGERATION`: vertical scale of the terrain.

The terrain itself is in `assets/terrain/`: `dem.json` (Copernicus DEM GLO-30, 718 × 462 samples),
`optical.jpg` (Sentinel-2, 25 May 2021) and `sar.jpg` (Sentinel-1, 15 Dec 2026), all on the same grid.

## Outside services

- three.js r128 from cdnjs (homepage, Bio page and OSINT & Geospatial page).
- Fonts from Google Fonts: Archivo, IBM Plex Mono, Instrument Serif.

## Credits

Contains modified Copernicus Sentinel data and Copernicus DEM data. The bridge banner uses a Sentinel-1 image of
14 Dec 2026 (`assets/crimean-bridge-sar.png`, rotated to the bridge's bearing of 150°) and the road alignment from
OpenStreetMap (© OpenStreetMap contributors, ODbL). The rail bridge's position and the structure's details are
modelled from published dimensions, not surveyed. The vessel detections shown on the radar
image are simulated.
