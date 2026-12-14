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

## Motion

- **First visit:** a 1.2 s intro (stars fade in, the name types itself in). Skipped on later visits.
- **About:** a black hole transition. The visible page is captured with html2canvas and a Three.js shader lenses it, spirals it in, runs a tunnel and a white-hole flash, then lands on About.
- **Experience (from Home):** the black hole to About, then the camera pulls back into a cockpit with the page visible through the glass, warps and lands on Experience. Full version once per visit, a 1 s warp after that.
- **Projects:** a binary neutron star merger when the cards come into view: inspiral with a gravitational-wave chirp rippling the stars, merger flash, black hole with an accretion disk, twin jets, a kilonova cooling from blue-white to red, ripples ringing down, then the ejecta settle into the cards. `MERGER_LENGTH` in `transitions.js` picks the first-visit length: `'5s'` (default) or `'3s'`. 5 s was chosen because the post-merger stage (jets, kilonova cooling) gets about 2.4 s instead of 1.3 s and reads clearly; both ran equally smoothly. Later visits get a 1 s version; scrolling (after the first moment), Esc, a click or Skip ends it.
- **Sections:** the skills list draws a constellation, the contact beacon pulses.
- Every transition can be skipped (Skip button, Esc or a click). With reduced motion it is a plain fade, and there is no intro.
- Three.js loads after the page; the transitions live in `transitions.js`.

## Layout

- `index.html`, `style.css`, `script.js`: the page
- `assets/js/three-bundle.js`: Three.js r128 plus the post-processing add-ons, self-hosted
- `transitions.js`, `assets/js/html2canvas.min.js`: the About and Experience transitions and the page-capture library (loaded when idle)
- `assets/fonts/`: Syne and Instrument Sans (self-hosted)
- `assets/audio/`: background tracks, loaded only when music is turned on
- `404.html`, `vercel.json`: hosting extras
