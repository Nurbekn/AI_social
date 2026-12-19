const http = require('node:http');
const { Duplex } = require('node:stream');

class LocalSocket extends Duplex {
  _read() {}
  _write(chunk, _encoding, done) {
    this.peer.push(Buffer.from(chunk));
    done();
  }
  _final(done) {
    this.peer.push(null);
    done();
  }
  setTimeout() {
    return this;
  }
  setNoDelay() {
    return this;
  }
  setKeepAlive() {
    return this;
  }
  destroySoon() {
    this.end();
  }
}

// Exercise Node's HTTP parser, Express routing and Nest middleware without binding a port.
function request(
  app,
  method,
  path,
  { token, body, raw, contentType, binary = false, headers = {} } = {},
) {
  return new Promise((resolve, reject) => {
    const client = new LocalSocket();
    const server = new LocalSocket();
    client.peer = server;
    server.peer = client;
    app.getHttpServer().emit('connection', server);
    const payload = raw ?? (body === undefined ? null : JSON.stringify(body));
    const req = http.request(
      {
        method,
        path,
        host: 'localhost',
        createConnection: () => client,
        headers: {
          Connection: 'close',
          ...headers,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload === null
            ? {}
            : {
                'Content-Type': contentType ?? 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          clearTimeout(timeout);
          client.destroy();
          server.destroy();
          const buffer = Buffer.concat(chunks);
          const text = buffer.toString('utf8');
          try {
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: binary ? buffer : text ? JSON.parse(text) : null,
            });
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    const timeout = setTimeout(() => {
      req.destroy(new Error('Offline HTTP request timed out'));
      server.destroy();
    }, 8000);
    req.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    req.end(payload ?? undefined);
  });
}

module.exports = { request };
