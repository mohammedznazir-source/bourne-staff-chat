"""Build the app: npm install, then: python3 build.py 1.0.1
Folds the images and QR library into src/app.html -> public/index.html, bundles src/store.js -> public/store.js,
copies web/ (service worker, manifest, icons) into public/, and writes public/version.txt, which tells phones
that a new version is ready. Pushing to main publishes public/ to https://drug-order-check.firebaseapp.com/"""
import base64, subprocess, sys, pathlib, shutil
here = pathlib.Path(__file__).parent
V = sys.argv[1] if len(sys.argv) > 1 else sys.exit('Give a new version number, e.g. python3 build.py 1.0.1')
run = lambda *a: subprocess.run(['npx', 'esbuild', *a], cwd=here, check=True, capture_output=True, text=True).stdout
s = (here / 'src/app.html').read_text()
for k in ('tile', 'body', 'wl', 'wr', 'icon'):
    s = s.replace('%%' + k.upper() + '%%', 'data:image/webp;base64,' + base64.b64encode((here / f'src/img/{k}.webp').read_bytes()).decode())
s = s.replace('%%QRLIB%%', run('node_modules/qrcode-generator/qrcode.js', '--minify')).replace('%%V%%', V)
out = here / 'public'
out.mkdir(exist_ok=True)
(out / 'index.html').write_text(s)
run('src/store.js', '--bundle', '--minify', '--format=iife', '--global-name=Store', '--target=es2020', '--outfile=public/store.js')
for f in ('sw.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'):
    shutil.copyfile(here / 'web' / f, out / f)
(out / 'version.txt').write_text(V)
print('Built', V)
