# The Cosmos Portfolio

Nikshey Yadav's portfolio: a one-page site over a live Three.js starfield (icosahedron, 4D tesseract, galaxies, bloom), with optional background music.

Plain static files, no build step. Open `index.html` or serve the folder with any static server.

## Updating the resume

The PDF is generated from `assets/resume-source.html` (print it to PDF, A4, one page). Edit the HTML, re-print, and replace the PDF.

Every Resume button reads one constant at the top of `script.js`:

```js
const RESUME_URL = 'assets/Nikshey_Yadav_Resume.pdf';
```

Either replace `assets/Nikshey_Yadav_Resume.pdf` with a new file of the same name, or point `RESUME_URL` somewhere else (for example a Google Drive link).

## Support links

The coffee buttons (Contact and footer) read `COFFEE_URL` near the top of `script.js` and stay hidden while it is empty. The amounts ($1, or a custom one) are chosen on the Buy Me a Coffee page itself, under Supporters > Settings > Suggested amounts. The ElevenLabs link in "Tools I work with" is an affiliate link and is labelled as one.

## Motion

- **First visit:** a 1.2 s intro (stars fade in, the name types itself in). Skipped on later visits.
- **About:** a black hole transition. The visible page is captured with html2canvas and a Three.js shader lenses it, spirals it in, runs a tunnel and a white-hole flash, then lands on About.
- **Experience (from Home):** the black hole to About, then the camera pulls back into a cockpit with the page visible through the glass, warps and lands on Experience. Full version once per visit, a 1 s warp after that.
- **Projects:** clicking Projects (or reaching the cards for the first time) flies the camera into a random star of the background and plays a full-screen binary neutron star merger, modelled on NASA Goddard's GW170817 visualisations: tidally stretched stars shedding streams, a chirping gravitational-wave warp of the whole frame, a merger flash with bloom, a black hole in a torus, jets with shock lobes, and a kilonova cooling from blue-white to red. The ejecta then settle into the project cards. `MERGER_LENGTH` in `transitions.js` picks the first-visit length (`'5s'` default, or `'3s'`); later visits get a short version.
- **Contact and Home:** a short warp. Every nav link has its own transition; clicking the section you are on replays it.
- **Sections:** the skills list draws a constellation, the contact beacon pulses.
- Every transition can be skipped (Skip button, Esc or a click). With reduced motion it is a plain fade, and there is no intro.
- Three.js loads after the page; the transitions live in `transitions.js`.

## Project links

All eight project buttons go to their `nikshey.xyz` domains. Each card keeps its domain in `data-domain`; a key in `LIVE_PROJECT_DOMAINS` near the top of `script.js` makes the button use it (set `data-label` on the button to keep a label other than "Try it").

## Layout

- `index.html`, `style.css`, `script.js`: the page
- `assets/js/three-bundle.js`: Three.js r128 plus the post-processing add-ons, self-hosted
- `transitions.js`, `assets/js/html2canvas.min.js`: the About and Experience transitions and the page-capture library (loaded when idle)
- `assets/fonts/`: Syne and Instrument Sans (self-hosted)
- `assets/audio/`: background tracks, loaded only when music is turned on
- `404.html`, `vercel.json`: hosting extras
