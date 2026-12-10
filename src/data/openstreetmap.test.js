import { describe, expect, it } from 'vitest';
import { overpassError } from './openstreetmap.js';

describe('overpassError', () => {
  it('turns gateway timeouts into a retry hint instead of an HTML page', async () => {
    const error = await overpassError(
      new Response('<html><body><h1>504 Gateway Time-out</h1></body></html>', { status: 504 }),
    );
    expect(error.message).toMatch(/busy or timed out \(504\)/);
    expect(error.message).not.toMatch(/</);
  });
  it('keeps a stripped detail for other failures', async () => {
    const error = await overpassError(
      new Response('<p>runtime error: query too large</p>', { status: 400 }),
      'Overpass query',
    );
    expect(error.message).toBe('Overpass query failed (400): runtime error: query too large');
  });
});
