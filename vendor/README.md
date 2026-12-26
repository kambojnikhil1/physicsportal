# Third-party code, served from this site

These libraries used to load from cdn.jsdelivr.net. They are now copied here so
that no outside server can change the code that runs while students and staff
are logged in. Versions are pinned in the file names.

| File | Package | Licence |
| --- | --- | --- |
| `supabase-js-2.120.1.js` | `@supabase/supabase-js@2.120.1`, bundled with esbuild (`export { createClient }`, `--format=esm --platform=browser --minify`) | MIT |
| `dompurify-3.5.1.js` | `dompurify@3.5.1` `dist/purify.es.mjs` | Apache-2.0 / MPL-2.0 |
| `fflate-0.8.2.js` | `fflate@0.8.2` `esm/browser.js` | MIT |
| `katex/` | `katex@0.19.1` `dist/katex.min.{js,css}`, `contrib/auto-render.min.js`, `fonts/*.woff2` | MIT |
| `three-0.188.0.js` | `three@0.188.0`: only the parts the 3D simulators use (plus OrbitControls, RoomEnvironment, RoundedBoxGeometry, Reflector), bundled with esbuild (`--format=iife --global-name=THREE --minify`). Loaded only by the simulators that use `sims/kit3d.js` | MIT |

To update one: `npm i <package>@<version>` in a scratch folder, copy (or re-bundle)
the same file, rename it with the new version, and change the import that uses it
(`js/supa.js`, `js/course/content.js`, `js/views/staff/canvas-import.js`, `index.html`).
