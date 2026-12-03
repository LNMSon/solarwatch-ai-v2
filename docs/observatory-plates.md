# Reading the two observatory plates

[Public Heliograph](https://heliograph-gamma.vercel.app/) is the deployed site. The [desktop](screenshots/desktop-observatory.png) and [390 px](screenshots/mobile-observatory.png) pictures in this guide are from the local archive build, not evidence that these changes have been deployed.

**The Sun** is a photographed disk seen from near Earth. Change wavelength or use **Detail ×2** to inspect the center of that same composite. Its timestamp is the composite start. Only the [historical globe](screenshots/mobile-archive-globe.png) rotates: the cylindrical map combines STEREO and SDO imagery from April 2011. A horizontal drag turns it; West, East, the arrow keys and Home offer alternatives. No rotation runs unattended.

The landing spread puts the dated bulletin, conditional six-hour outlook and NOAA’s R/S/G impact scales beside the photograph on desktop and immediately below it on phones. The source caption is part of the original image: the normal frame contains the entire raster. Magnification is an explicit inspection mode. The Solar System preview follows the bulletin rather than interrupting it.

**Solar System** is a diagram, not another camera. Each body starts at its calculated heliocentric longitude at midnight UTC. Overhead shows the ecliptic face-on; Inclined compresses its vertical axis and rolls the diagram. The shaded symbols, their sizes and the spacing of paths are graphic conventions, not images of illuminated hemispheres or measurements of distance. Use the AU readouts for distance. The numbered links expose each estimated longitude to assistive technology.

Choose a path, body or numbered planet to enter [Orbits](screenshots/desktop-mars-orbits.png). The focused path and dotted line identify the destination and its connection to the Sun. **System overview** changes the camera without resetting the comparison. In [the phone layout](screenshots/mobile-mars-orbits.png), the map and light-time controls precede the settings; short screens put Play first. Reduced motion replaces playback with a static, ordered arrival list. The date, band and destination remain in the existing shareable URL; magnification and camera framing are local viewing aids.

**+30 days** advances from the selected UTC date. It is disabled if the result exceeds the supported date range. Prospective forecast windows instead start at the recorded issue second and end six hours later. Older exact-hour issues retain their original windows. The original held-out evaluation has not been extended to off-hour runs.

## Interaction references

Inspected in Chromium on December 3, 2026. These are interaction references; no code, models or textures were imported from these sites.

| Reference | What happened in the browser | Decision for Heliograph |
|---|---|---|
| [NASA Eyes on the Solar System](https://eyes.nasa.gov/apps/solar-system/) | Selecting the visible Mars label changed the address to `#/mars`. The Mars information panel appeared alongside the existing time slider, with Info, Toolbox and View Options. | Keep the object addressable. Selecting a body changes the comparison without introducing a separate clock or a new application. |
| [NASA Eyes on the Earth](https://eyes.nasa.gov/apps/earth/) | Selecting Aqua opened `#/satellites/aqua` with Back, time in orbit, Compare Size and mission-specific datasets. | Provide an explicit route out of visual focus; keep the destination’s measurements beside its diagram. |
| [Solar System Scope](https://www.solarsystemscope.com/) | Start changed the launcher to Loading. The page says the online model requires desktop WebGL; no completed in-model interaction was verified in this visit. | Show the diagram immediately. Use native links and buttons on phones rather than a WebGL entry gate. |
| [Public Heliograph](https://heliograph-gamma.vercel.app/) | 3D archive switched the title to Historical solar map, set `band=archive` and exposed West, Reset and East. The linked NASA caption explicitly said April 2011. | Preserve this source switch. Enlarging the NOAA image must not imply that it is a full-surface map. |

## Local verification

Run `bash scripts/check_frontend.sh` from the repository root. It runs the TypeScript check, Vite production build, forecast and source guards, geometry reference tests, forecast-anchor navigation and `frontend/tests/system-plate.test.mjs` against an isolated archive preview. The geometry check covers eight Horizons vectors and 1,461 days × eight DE405 vectors; the projection does not modify those calculations.

Chromium checked keyboard activation, touch selection on the Mars path, native Back, selection after reload, reduced-motion arrival order, horizontal overflow, console errors and visibility of Mars Play. In a separate 390 px Chromium touch drag the archive globe moved from 0° to 317°. The saved viewport captures use the December 2 archive; the forecast tests distinguish a historical issue from a current outlook. These checks do not establish live publication reliability or physical-device GPU performance.

At 390 × 844 in the local archive capture, the full NOAA frame ended at y=482, the bulletin headline at y=670, and the six-hour gauge legend at y=830. On the direct December 31 Mars URL, idle Play ended at y=412 and the whole Follow the Light section at y=589. The nav, date, Today, +30 days, planet, overview, Play, Reset and speed controls measured at least 44 × 44 CSS pixels. At 1440 × 900, the full image ended at y=799 and the gauge legend at y=548.
