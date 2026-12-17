# Photo textures and skies (to finish in a session on the "vier-bruder" environment)
1. `python3 -I tools/polyhaven.py .` (needs numpy + Pillow; reaches api.polyhaven.com and dl.polyhaven.org). Writes maps/tex/*, maps/sky/*.jpg, maps/photo.js, maps/CREDITS-polyhaven.txt.
2. Check the look: `npm i puppeteer-core three@0.128 mqtt@4` in /home/user/t, copy tools/srv.js + tools/mapview.js there, `VB_DIR=<repo> node mapview.js /tmp/mv` and look at /tmp/mv_<map>.png. Renderer is gamma-space: if textures look burnt out or too dark, tweak match_mean / sky targets in polyhaven.py and rerun.
3. Delete tools/ (the site serves the repo root), merge into main, push. If /mnt/project-files/vier-bruder exists, copy the changed files there too.
