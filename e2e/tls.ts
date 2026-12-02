/* A TLS test host for WebKit (D03-04, D11-08). WebKit refuses Secure cookies on http://localhost, so its tests reach
   the same server through https://localhost:<port>: a throwaway self-signed certificate made with openssl, and a
   TLS terminator that pipes each connection to the plain HTTP test server. Nothing here is used outside tests. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:tls';

export async function tlsHost(port: number, target: number): Promise<{ origin: string; close(): Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), 'echo-tls-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-days', '1', '-subj', '/CN=localhost',
      '-addext', 'subjectAltName=DNS:localhost', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' });
    const open = new Set<{ destroy(): void }>();
    const server: Server = createServer({ key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) }, (socket) => {
      const up = connect(target, 'localhost');
      open.add(socket); open.add(up);
      socket.pipe(up).pipe(socket);
      const end = () => { socket.destroy(); up.destroy(); open.delete(socket); open.delete(up); };
      socket.on('error', end); up.on('error', end); socket.on('close', end); up.on('close', end);
    });
    await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(port, 'localhost', ok); });
    return { origin: `https://localhost:${port}`, close: () => new Promise((ok) => { server.close(() => ok()); for (const x of open) x.destroy(); }) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
