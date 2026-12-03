# Lanternvale

A tiny generative exploration game that runs in the browser. You make camp in a mystical forest above winding lakes and rivers. Ruins of elven libraries and music halls lie among the trees, and guardian creatures of old power roam near their shrines. Far off, a castle-town on the sea launches its festival of lights into the sunset.

**Play:** https://csmdeschamps.github.io/game-explorer/

- **Generated locally:** every seed grows a different land in your browser, with new terrain, rivers, lakes, ruins, creatures, place names and music. Type any word as a seed, or click *New seed*. The seed stays in the URL, so you can share a world.
- **Small:** plain JavaScript and raw WebGL2. No libraries, no build step, no image or audio files.
- **Alive:** a full day and night cycle, wind in the trees, fireflies, auroras, birds and fish, wandering guardians, and generative elven music with spatial ambient sound.

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrows | Wander |
| Mouse | Look (click to capture the mouse) |
| Shift | Run |
| Space | Leap (in flight: rise) |
| F | Spirit flight |
| T (hold) | Hasten time |
| M | Toggle sound |
| H | Hide the interface |
| P | Save a picture |
| Esc | Menu |

On touch screens, drag on the left half of the screen to move and on the right half to look.

## Run locally

Open `index.html` directly, or serve the folder:

```
python -m http.server 8765
```

## Structure

| File | Role |
| --- | --- |
| `js/core.js` | RNG, simplex noise, matrices, WebGL and low-poly geometry helpers, instanced meshes |
| `js/world.js` | Seeded world generation: heightfield, river, lakes, sites, flora, names |
| `js/render.js` | Day/night lighting, sky (sun, moon, stars, aurora, clouds), terrain, water, flora, GPU particles |
| `js/grass.js` | GPU-instanced meadow grass with rolling wind gusts |
| `js/post.js` | HDR pipeline: MSAA, bloom, sun shafts, filmic shoulder, colour grade, vignette, grain |
| `js/landmarks.js` | Castle-town and festival, elven ruins, shrines, the camp |
| `js/life.js` | Guardian creatures and ambient wildlife |
| `js/audio.js` | Generative score and spatial ambience (Web Audio) |
| `js/main.js` | Boot, player controller, HUD, discoveries, frame loop |
