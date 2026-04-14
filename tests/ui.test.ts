// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFactorsMarkup,
  buildSummaryMarkup,
  factorTone,
  gradeColor,
  mountApp,
} from '../public/app.js';

const sampleResult = {
  address: 'Blackrock Dublin',
  total: 80,
  grade: 'A',
  mock: true,
  factors: [
    { name: 'BER Rating', weight: 25, raw_score: 55, weighted: 14, detail: 'Area average: C2' },
    { name: 'Flood Risk', weight: 20, raw_score: 100, weighted: 20, detail: 'Low risk' },
    { name: 'Walkability', weight: 25, raw_score: 88, weighted: 22, detail: '7 amenities within 1km' },
    { name: 'Transport', weight: 20, raw_score: 80, weighted: 16, detail: '4 transit stops nearby' },
    { name: 'Air Quality', weight: 10, raw_score: 80, weighted: 8, detail: 'AQI 52 - Moderate' },
  ],
};

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('UI helpers', () => {
  it('returns the correct grade colors and factor tones', () => {
    expect(gradeColor('A')).toBe('#93f2a8');
    expect(factorTone(45)).toEqual(['#ffbc75', '#ff8e53']);
  });

  it('builds summary and factor markup from the result payload', () => {
    const summary = buildSummaryMarkup(sampleResult);
    const factors = buildFactorsMarkup(sampleResult);

    expect(summary).toContain('Grade A for Blackrock Dublin');
    expect(summary).toContain('Mock data');
    expect(factors).toContain('Weighted factor breakdown');
    expect(factors).toContain('BER Rating');
    expect(factors).toContain('Air Quality');
  });
});

describe('mountApp', () => {
  it('submits the lookup form and renders the returned score', async () => {
    document.body.innerHTML = `
      <form id="score-form">
        <input id="addr" value="Blackrock Dublin" />
        <button id="btn" type="submit">Score</button>
      </form>
      <div id="result"></div>
      <section id="summary" hidden></section>
      <section id="factors" hidden></section>
    `;

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => sampleResult,
    })));

    mountApp(document);
    document.getElementById('score-form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await vi.waitFor(() => {
      expect(document.getElementById('summary')?.hidden).toBe(false);
      expect(document.getElementById('summary')?.innerHTML).toContain('Grade A for Blackrock Dublin');
      expect(document.getElementById('factors')?.innerHTML).toContain('Walkability');
    });
  });
});
