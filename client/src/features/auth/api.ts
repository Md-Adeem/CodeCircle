import { apiUrl } from '../../lib/api';
export type AccountUser = {
  username: string;
  role: 'student' | 'admin';
  verified: boolean;
  xp: number;
  coins: number;
  streak: number;
};
export type AuthMessage = { message: string; devVerificationUrl?: string };
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export async function authRequest<T>(
  path: string,
  body?: object,
  method: 'POST' | 'PUT' = 'POST',
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(apiUrl(path), {
    signal,
    credentials: 'include',
    cache: 'no-store',
    ...(body === undefined
      ? {}
      : {
          method,
          headers: { 'Content-Type': 'application/json', 'X-CodeCircle-Request': '1' },
          body: JSON.stringify(body),
        }),
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const retry = data?.error?.retryAfterSeconds;
    const message = data?.error?.message ?? 'Request failed. Check the API connection.';
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'REQUEST_FAILED',
      Number.isInteger(retry) && retry > 0 ? message + ' Retry after ' + retry + ' seconds.' : message,
    );
  }
  if (!data) throw new ApiError(502, 'INVALID_RESPONSE', 'The service is restarting. Please retry.');
  return data as T;
}
