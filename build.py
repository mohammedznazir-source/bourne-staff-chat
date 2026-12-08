"""Build the app: npm install, then: python3 build.py 1.0.1
Folds the images and QR library into src/app.html -> index.html, bundles src/store.js -> store.js,
and writes version.txt, which tells phones that a new version is ready."""
import base64, subprocess, sys, pathlib
here = pathlib.Path(__file__).parent
V = sys.argv[1] if len(sys.argv) > 1 else sys.exit('Give a new version number, e.g. python3 build.py 1.0.1')
run = lambda *a: subprocess.run(['npx', 'esbuild', *a], cwd=here, check=True, capture_output=True, text=True).stdout
s = (here / 'src/app.html').read_text()
for k in ('tile', 'body', 'wl', 'wr', 'icon'):
    s = s.replace('%%' + k.upper() + '%%', 'data:image/webp;base64,' + base64.b64encode((here / f'src/img/{k}.webp').read_bytes()).decode())
s = s.replace('%%QRLIB%%', run('node_modules/qrcode-generator/qrcode.js', '--minify')).replace('%%V%%', V)
(here / 'index.html').write_text(s)
run('src/store.js', '--bundle', '--minify', '--format=iife', '--global-name=Store', '--target=es2020', '--outfile=store.js')
(here / 'version.txt').write_text(V)
print('Built', V)
