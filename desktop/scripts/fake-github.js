// Stand-in for GitHub Pages while trying the app on one PC, at http://127.0.0.1:8787/
// A file is served from desktop/sandbox/github first, then from ../publish — so saving a file in sandbox\github is
// "uploading it to GitHub" for the test app, and a published app update (publish\app) can be tried before uploading.
//   node scripts/fake-github.js [folder ...] [--port 8787]
const http = require('http');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const pi = args.indexOf('--port');
const port = pi >= 0 ? +args[pi + 1] : 8787;
const given = args.filter((a, i) => pi < 0 || (i !== pi && i !== pi + 1));
const roots = (given.length ? given : [path.join(__dirname, '..', 'sandbox', 'github'), path.join(__dirname, '..', '..', 'publish')]).map(d => path.resolve(d));
const TYPES = { '.json': 'application/json; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.sig': 'text/plain' };

const server = http.createServer((req, res) => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }; // like GitHub Pages (CORS)
  let rel;
  try { rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, ''); } catch (e) { rel = ''; }
  const file = rel && roots.map(r => path.join(r, ...rel.split('/'))).find(f => roots.some(r => f.startsWith(r + path.sep)) && fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file) { res.writeHead(404, headers); res.end('not found'); return; }
  res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
server.on('error', e => { // try-app.cmd run twice: the first stand-in keeps serving the same folders
  console.log(e.code === 'EADDRINUSE' ? `GitHub stand-in already running on port ${port}` : e.message);
  process.exit(0);
});
server.listen(port, '127.0.0.1', () => console.log(`GitHub stand-in: http://127.0.0.1:${port}/  ->  ${roots.join('  then  ')}`));
