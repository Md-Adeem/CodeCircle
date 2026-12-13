import { describe, expect, it } from 'vitest';
import { apiUrl } from './api';
describe('API URL', () => {
 it('defaults to same-origin when blank',()=>expect(apiUrl('/health','')).toBe('/api/v1/health'));
 it('normalizes a configured origin',()=>expect(apiUrl('health','https://api.example.com/')).toBe('https://api.example.com/api/v1/health'));
});
