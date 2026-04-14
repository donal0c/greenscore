import { describe, expect, it } from 'vitest';
import { loadFixture } from '../src/mock.js';

describe('loadFixture', () => {
  it('loads JSON fixture data from the fixtures directory', () => {
    const data = loadFixture<{ ber_rating: string; area_average: string }>('ber_response.json');

    expect(data.ber_rating).toBe('C1');
    expect(data.area_average).toBe('C2');
  });
});
