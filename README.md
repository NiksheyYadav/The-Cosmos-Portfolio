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

## Layout

- `index.html`, `style.css`, `script.js`: the page
- `assets/js/three-bundle.js`: Three.js r128 plus the post-processing add-ons, self-hosted
- `assets/fonts/`: Syne and Instrument Sans (self-hosted)
- `assets/audio/`: background tracks, loaded only when music is turned on
- `404.html`, `vercel.json`: hosting extras
