// A small stand-in for a help desk, to try the "Send to support" button on your own computer.
// It prints each message and keeps nothing.
//
//   node examples/support-receiver.js 8090 http://localhost:8080
//
// The second value is the address of the page with the guide. Only that page may send.
// It is an example to start from, not something to put on the internet as it is:
// a real one also needs a limit on how often one visitor can send.

import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const LIMIT = 20000; // bytes
const FIELDS = ['guide', 'title', 'step', 'language', 'message'];

/** Checks one request body. Returns the message, or null if it is not one. */
export function readMessage(body) {
  let m;
  try { m = JSON.parse(body); } catch { return null; }
  if (!m || FIELDS.some((f) => typeof m[f] !== 'string') || !m.message.trim()) return null;
  return Object.fromEntries(FIELDS.map((f) => [f, m[f]]));
}

export function receiver(origin, onMessage) {
  return createServer((request, response) => {
    const end = (status) => {
      response.writeHead(status, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type', Vary: 'Origin' });
      response.end();
    };
    if (request.headers.origin !== origin) { end(403); return; }
    if (request.method === 'OPTIONS') { end(204); return; }
    if (request.method !== 'POST') { end(405); return; }
    const parts = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size <= LIMIT) parts.push(chunk);
    });
    request.on('end', async () => {
      if (size > LIMIT) { end(413); return; }
      const message = readMessage(Buffer.concat(parts).toString('utf8'));
      if (!message) { end(400); return; }
      try { await onMessage(message); end(204); } catch { end(502); }
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [port = '8090', origin = 'http://localhost:8080'] = process.argv.slice(2);
  receiver(origin, (m) => console.log(`\n${m.title} (${m.guide}, step ${m.step}, ${m.language})\n${m.message}`))
    .listen(Number(port), '127.0.0.1', () => console.log(`Waiting for messages from ${origin} on http://localhost:${port}`));
}
