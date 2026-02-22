import http from 'node:http';
import { PassThrough } from 'node:stream';
import { URL } from 'node:url';

interface TestResponse {
  status: number;
  body: any;
  text: string;
  headers: Record<string, unknown>;
}

class RequestBuilder {
  private app: any;
  private method: string;
  private path: string;
  private headers: Record<string, string> = {};
  private body: any = undefined;
  private queryParams: Record<string, string> = {};

  constructor(app: any, method: string, path: string) {
    this.app = app;
    this.method = method.toUpperCase();
    this.path = path;
  }

  set(name: string, value: string) {
    this.headers[name.toLowerCase()] = value;
    return this;
  }

  query(params: Record<string, string | number | boolean>) {
    for (const [key, value] of Object.entries(params)) {
      this.queryParams[key] = String(value);
    }
    return this;
  }

  send(body?: any) {
    this.body = body;
    return this;
  }

  private buildUrl(): string {
    const url = new URL(this.path, 'http://localhost');
    for (const [key, value] of Object.entries(this.queryParams)) {
      url.searchParams.set(key, value);
    }
    return url.pathname + url.search;
  }

  private async execute(): Promise<TestResponse> {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket as any);
    req.method = this.method;
    req.url = this.buildUrl();
    req.headers = { ...this.headers };

    let payload: string | null = null;
    if (this.body !== undefined) {
      if (typeof this.body === 'string') {
        payload = this.body;
      } else {
        payload = JSON.stringify(this.body);
        if (!req.headers['content-type']) {
          req.headers['content-type'] = 'application/json';
        }
      }
      req.headers['content-length'] = Buffer.byteLength(payload).toString();
    }

    const res = new http.ServerResponse(req);
    res.assignSocket(socket as any);

    const chunks: Buffer[] = [];
    res.write = ((chunk: any, encoding?: any, cb?: any) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      if (typeof cb === 'function') cb();
      return true;
    }) as any;

    res.end = ((chunk?: any, encoding?: any, cb?: any) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      if (typeof cb === 'function') cb();
      queueMicrotask(() => res.emit('finish'));
      return res;
    }) as any;

    const finished = new Promise<void>((resolve) => {
      res.on('finish', () => resolve());
    });

    this.app.handle(req, res);

    if (payload !== null) {
      req.push(payload);
    }
    req.push(null);

    await finished;

    const text = Buffer.concat(chunks).toString('utf8');
    const headers = res.getHeaders();

    let body: any = text;
    const contentType = typeof headers['content-type'] === 'string' ? headers['content-type'] : '';
    if (contentType.includes('application/json') && text.length > 0) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    return {
      status: res.statusCode,
      body,
      text,
      headers,
    };
  }

  then<TResult1 = TestResponse, TResult2 = never>(
    onfulfilled?: ((value: TestResponse) => TResult1 | PromiseLike<TResult1>) | undefined | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null,
  ) {
    return this.execute().then(onfulfilled, onrejected);
  }
}

function createRequest(app: any) {
  return {
    get(path: string) {
      return new RequestBuilder(app, 'GET', path);
    },
    post(path: string) {
      return new RequestBuilder(app, 'POST', path);
    },
    put(path: string) {
      return new RequestBuilder(app, 'PUT', path);
    },
    delete(path: string) {
      return new RequestBuilder(app, 'DELETE', path);
    },
    patch(path: string) {
      return new RequestBuilder(app, 'PATCH', path);
    },
  };
}

export default createRequest;
