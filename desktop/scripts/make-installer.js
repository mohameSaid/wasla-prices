// Build dist/<productName>-Setup-<version>.exe from the dist/win*-unpacked folder with build/installer.nsi
// (own NSIS script: the uninstaller is written at install time, so nothing has to run during the build)
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { getMakeNsisPath } = require('app-builder-lib/out/toolsets/windows');
const { version, productName } = require('../package.json');

const root = path.resolve(__dirname, '..');
// electron-builder names the folder by architecture: win-unpacked (x64), win-ia32-unpacked (32-bit)
const unpacked = fs.readdirSync(path.join(root, 'dist')).filter(n => /^win.*-unpacked$/.test(n));
if (unpacked.length !== 1) throw new Error(`expected one dist/win*-unpacked folder, found: ${unpacked.join(', ') || 'none'}`);
const src = path.join(root, 'dist', unpacked[0]);
const out = path.join(root, 'dist', `${productName}-Setup-${version}.exe`);
const png = path.join(root, 'build', 'icon.png');
const ico = path.join(root, 'build', 'icon.ico');

// icon.ico = one 256×256 PNG entry (supported by Windows Vista and later)
function writeIco(pngFile, icoFile) {
  const data = fs.readFileSync(pngFile);
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);  // ICO, 1 image
  head.writeUInt8(0, 6); head.writeUInt8(0, 7);                                   // 0 = 256 px
  head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);                          // planes, bpp
  head.writeUInt32LE(data.length, 14); head.writeUInt32LE(22, 18);                // size, offset
  fs.writeFileSync(icoFile, Buffer.concat([head, data]));
}

(async () => {
  if (!fs.existsSync(path.join(src, productName + '.exe'))) throw new Error(`${src} has no ${productName}.exe — run electron-builder --dir first`);
  writeIco(png, ico);
  const makensis = await getMakeNsisPath(null); // electron-builder downloads NSIS into its cache if needed
  fs.rmSync(out, { force: true });
  execFileSync(makensis.path, [
    '-INPUTCHARSET', 'UTF8', '-V2',
    `-DVERSION=${version}`, `-DSRC_DIR=${src}`, `-DOUT_FILE=${out}`, `-DICON=${ico}`,
    path.join(root, 'build', 'installer.nsi'),
  ], { stdio: 'inherit', env: { ...process.env, ...(makensis.env || {}) } });
  console.log(`installer: ${out} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
})().catch(e => { console.error(e.message || e); process.exit(1); });
