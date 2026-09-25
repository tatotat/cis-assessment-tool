import { describe, it, expect } from 'vitest';
import { generatePrimaryShades } from './settings';

describe('generatePrimaryShades', () => {
  it('keeps the input color as shade 600 unchanged', () => {
    const shades = generatePrimaryShades('#0d4a4a');
    expect(shades[600]).toBe('13 74 74');
  });

  it('mixes lighter shades toward white (each channel increases or stays at 255)', () => {
    const shades = generatePrimaryShades('#0d4a4a');
    const [r600, g600, b600] = shades[600].split(' ').map(Number);
    const [r50, g50, b50] = shades[50].split(' ').map(Number);
    expect(r50).toBeGreaterThanOrEqual(r600);
    expect(g50).toBeGreaterThanOrEqual(g600);
    expect(b50).toBeGreaterThanOrEqual(b600);
  });

  it('mixes darker shades toward black (each channel decreases or stays at 0)', () => {
    const shades = generatePrimaryShades('#0d4a4a');
    const [r600, g600, b600] = shades[600].split(' ').map(Number);
    const [r900, g900, b900] = shades[900].split(' ').map(Number);
    expect(r900).toBeLessThanOrEqual(r600);
    expect(g900).toBeLessThanOrEqual(g600);
    expect(b900).toBeLessThanOrEqual(b600);
  });

  it('produces all ten expected shade keys', () => {
    const shades = generatePrimaryShades('#1a6b6b');
    expect(Object.keys(shades).map(Number).sort((a, b) => a - b)).toEqual([
      50, 100, 200, 300, 400, 500, 600, 700, 800, 900,
    ]);
  });

  it('clamps channel values within 0-255 for extreme colors', () => {
    const shades = generatePrimaryShades('#ffffff');
    Object.values(shades).forEach(rgb => {
      rgb.split(' ').map(Number).forEach(v => {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(255);
      });
    });
  });
});
