export class NetworkError extends Error {
  public readonly cause?: unknown;

  constructor(message = 'Network request failed', cause?: unknown) {
    super(message);
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

export class TimeoutError extends Error {
  public readonly timeoutMs: number;

  constructor(timeoutMs: number, message = `Request timed out after ${timeoutMs}ms`) {
    super(message);
    this.name = 'TimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export class ServerError extends Error {
  public readonly status: number;
  public readonly body?: unknown;

  constructor(status: number, message = `Server responded with status ${status}`, body?: unknown) {
    super(message);
    this.name = 'ServerError';
    this.status = status;
    this.body = body;
  }
}

export interface ApiClientConfig {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;

function joinUrl(baseUrl: string, path: string): string {
  const trimmedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${trimmedBase}${normalizedPath}`;
}

async function parseErrorBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  try {
    if (contentType.includes('application/json')) {
      return await response.json();
    }
    const text = await response.text();
    return text || undefined;
  } catch {
    return undefined;
  }
}

export function createApiClient(config: ApiClientConfig = {}) {
  const baseUrl =
    config.baseUrl ??
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL)
      : '');
  const defaultTimeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = config.fetchImpl ?? globalThis.fetch.bind(globalThis);

  async function executeAttempt<T>(path: string, options: RequestOptions): Promise<T> {
    const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
    const controller = new AbortController();
    let timedOut = false;

    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    };

    try {
      const response = await fetchFn(joinUrl(baseUrl, path), {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await parseErrorBody(response);
        const fastApiErrorMsg =
          typeof errorBody === 'object' &&
          errorBody !== null &&
          'error' in errorBody &&
          typeof (errorBody as { error?: { message?: unknown } }).error?.message === 'string'
            ? (errorBody as { error: { message: string } }).error.message
            : null;
        const message =
          fastApiErrorMsg ??
          (typeof errorBody === 'object' &&
          errorBody !== null &&
          'detail' in errorBody &&
          typeof (errorBody as { detail: unknown }).detail === 'string'
            ? (errorBody as { detail: string }).detail
            : `HTTP ${response.status} ${response.statusText}`.trim());
        throw new ServerError(response.status, message, errorBody);
      }

      if (response.status === 204) {
        return undefined as T;
      }

      const contentLength = response.headers.get('content-length');
      if (contentLength === '0') {
        return undefined as T;
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof ServerError) {
        throw error;
      }
      if (timedOut || (error instanceof DOMException && error.name === 'AbortError')) {
        throw new TimeoutError(timeoutMs);
      }
      throw new NetworkError(
        error instanceof Error ? error.message : 'Network request failed',
        error,
      );
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    try {
      return await executeAttempt<T>(path, options);
    } catch (error) {
      if (error instanceof NetworkError) {
        return await executeAttempt<T>(path, options);
      }
      throw error;
    }
  }

  return {
    request,
    get: <T>(path: string, headers?: Record<string, string>) =>
      request<T>(path, { method: 'GET', headers }),
    post: <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
      request<T>(path, { method: 'POST', body, headers }),
    put: <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
      request<T>(path, { method: 'PUT', body, headers }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
export const apiClient = createApiClient();
