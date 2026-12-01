// Stand-in for GitHub Pages while trying the app on one PC: serves the .json files of a folder
// (default: desktop/sandbox/github) at http://127.0.0.1:8787/ — saving a file there = "uploading it to GitHub".
const http = require('http');
const fs = require('fs');
const path = require('path');

const dir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'sandbox', 'github'));
const port = +process.argv[3] || 8787;

const server = http.createServer((req, res) => {
  const name = path.basename(decodeURIComponent(req.url.split('?')[0]));
  const file = path.join(dir, name);
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }; // like GitHub Pages (CORS)
  if (!name.endsWith('.json') || !fs.existsSync(file)) { res.writeHead(404, headers); res.end('not found'); return; }
  res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});
server.on('error', e => { // try-app.cmd run twice: the first stand-in keeps serving the same folder
  console.log(e.code === 'EADDRINUSE' ? `GitHub stand-in already running on port ${port}` : e.message);
  process.exit(0);
});
server.listen(port, '127.0.0.1', () => console.log(`GitHub stand-in: http://127.0.0.1:${port}/  ->  ${dir}`));
