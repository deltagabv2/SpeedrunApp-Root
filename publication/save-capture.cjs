// Local helper for saving a browser screenshot supplied as base64.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
http.createServer((req, res) => {
  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><meta charset="utf-8"><title>Save store capture</title><h1>Save store capture</h1><form method="post"><textarea name="capture" rows="8" cols="70" placeholder="Screenshot base64"></textarea><p><button>Save JPEG</button></p></form>');
  }
  if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
  let body = '';
  req.on('data', chunk => { body += chunk; if (body.length > 20000000) req.destroy(); });
  req.on('end', () => {
    const data = Buffer.from(new URLSearchParams(body).get('capture') || '', 'base64');
    if (data[0] !== 0xff || data[1] !== 0xd8) { res.writeHead(400); return res.end('Invalid JPEG'); }
    fs.writeFileSync(path.join(__dirname, 'dashboard.jpg'), data);
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Screenshot saved.');
  });
}).listen(5180, '127.0.0.1', () => console.log('Local capture helper ready on 5180'));
