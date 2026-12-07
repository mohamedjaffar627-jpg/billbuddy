export class ApiError extends Error {
  status: number;
  code?: string;
  fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    code?: string,
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

type TokenGetter = () => Promise<string | null>;

let activeTokenGetter: TokenGetter = async () => null;

export function setAuthTokenGetter(getter: TokenGetter) {
  activeTokenGetter = getter;
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { skipAuth?: boolean; retries?: number } = {},
): Promise<T> {
  const { skipAuth = false, retries = 1, headers: customHeaders, ...fetchOptions } = options;
  const maxAttempts = fetchOptions.method === 'GET' || !fetchOptions.method ? retries + 1 : 1;

  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const headers = new Headers(customHeaders);
      if (!headers.has('Content-Type') && fetchOptions.body) {
        headers.set('Content-Type', 'application/json');
      }

      if (!skipAuth) {
        const token = await activeTokenGetter();
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
      }

      const response = await fetch(url, {
        ...fetchOptions,
        headers,
      });

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payload = isJson ? await response.json() : await response.text();

      if (!response.ok) {
        const errObj = typeof payload === 'object' && payload !== null ? payload : {};
        throw new ApiError(
          (errObj as { error?: string }).error || `Request failed (${response.status})`,
          response.status,
          (errObj as { code?: string }).code,
          (errObj as { errors?: Record<string, string> }).errors,
        );
      }

      return payload as T;
    } catch (err) {
      lastError = err;
      // Do not retry 4xx client/validation/auth errors
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      if (attempt < maxAttempts - 1) {
        await sleep(300 * (attempt + 1));
        continue;
      }
    }
  }

  if (lastError instanceof ApiError) throw lastError;
  throw new ApiError(
    lastError instanceof Error ? lastError.message : 'Network error. Please check your connection and retry.',
    0,
    'NETWORK_ERROR',
  );
}
