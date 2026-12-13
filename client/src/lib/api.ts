export function apiUrl(path: string, origin = import.meta.env.VITE_API_ORIGIN ?? ''): string {
  return `${origin.replace(/\/+$/, '')}/api/v1/${path.replace(/^\/+/, '')}`;
}
export type Health = { status: 'ok'; service: string; database: 'connected' | 'disconnected' | 'not_configured'; version: string };
export async function getHealth(signal?: AbortSignal): Promise<Health> {
  const response = await fetch(apiUrl('health'), { signal });
  if (!response.ok) throw new Error('API unavailable');
  return response.json() as Promise<Health>;
}
