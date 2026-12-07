import { describe, expect, it } from 'vitest';
import { createRacePaceBand } from './race-pace-band.js';
import { KM_PER_MILE } from './pace.js';

describe('createRacePaceBand', () => {
  it('uses exact marathon distance and rounds cumulative times without accumulating drift', () => {
    const band = createRacePaceBand({ distanceMeters: 42195, targetSeconds: 14400 })!;
    expect(band.splits).toHaveLength(43);
    expect(band.splits[0].elapsedSeconds).toBe(341);
    expect(band.splits[41].elapsedSeconds).toBe(Math.round(14400 * 42 / 42.195));
    expect(band.splits[42]).toEqual({
      distance: 42.195, elapsedSeconds: 14400, segmentSeconds: 67, finish: true,
    });
    expect(band.splits.reduce((sum, split) => sum + split.segmentSeconds, 0)).toBe(14400);
  });

  it('does not duplicate a finish that falls exactly on a checkpoint', () => {
    const band = createRacePaceBand({
      distanceMeters: 10000, targetSeconds: 3000, checkpointInterval: 5,
    })!;
    expect(band.splits).toEqual([
      { distance: 5, elapsedSeconds: 1500, segmentSeconds: 1500, finish: false },
      { distance: 10, elapsedSeconds: 3000, segmentSeconds: 1500, finish: true },
    ]);
  });

  it('preserves the physical race and finish time when checkpoints are in miles', () => {
    const band = createRacePaceBand({
      distanceMeters: 21097.5, targetSeconds: 7200, unit: 'mi',
    })!;
    expect(band.splits).toHaveLength(14);
    expect(band.paceSeconds).toBeCloseTo(7200 / (21.0975 / KM_PER_MILE));
    expect(band.splits[0].elapsedSeconds).toBe(Math.round(7200 * KM_PER_MILE / 21.0975));
    expect(band.splits.at(-1)?.distance).toBeCloseTo(13.1093787);
    expect(band.splits.at(-1)?.elapsedSeconds).toBe(7200);
  });

  it('allocates 51% to the first half and 49% to the second, keeping the exact goal', () => {
    const band = createRacePaceBand({
      distanceMeters: 10000, targetSeconds: 3000, strategy: 'negative',
    })!;
    expect(band.splits[4].elapsedSeconds).toBe(1530);
    expect(band.splits[0].segmentSeconds).toBe(306);
    expect(band.splits[5].segmentSeconds).toBe(294);
    expect(band.splits.at(-1)?.elapsedSeconds).toBe(3000);
  });

  it('integrates a checkpoint crossing the half-distance strategy change', () => {
    const band = createRacePaceBand({
      distanceMeters: 21097.5, targetSeconds: 6600, strategy: 'negative',
    })!;
    const expected = Math.round(6600 * (0.51 + (11 / 21.0975 - 0.5) * 0.98));
    expect(band.splits[10].elapsedSeconds).toBe(expected);
    expect(band.splits.every((split, i) => i === 0 || split.elapsedSeconds > band.splits[i - 1].elapsedSeconds)).toBe(true);
  });

  it.each([5000, 10000, 21097.5, 42195])('always includes one exact finish for %s meters', distanceMeters => {
    const band = createRacePaceBand({
      distanceMeters, targetSeconds: Math.round(distanceMeters * 0.3), unit: 'mi', checkpointInterval: 5,
    })!;
    expect(band.splits.filter(split => split.finish)).toHaveLength(1);
    expect(band.splits.at(-1)?.elapsedSeconds).toBe(band.targetSeconds);
  });

  it.each([
    { distanceMeters: 0 }, { distanceMeters: 21000 }, { distanceMeters: NaN },
    { targetSeconds: 0 }, { targetSeconds: -1 }, { targetSeconds: Infinity },
    { targetSeconds: 1800.5 }, { targetSeconds: 100 }, { targetSeconds: 40000 },
    { unit: 'yards' }, { checkpointInterval: 0 }, { checkpointInterval: 2 }, { strategy: 'random' },
  ])('rejects invalid inputs: %j', override => {
    expect(createRacePaceBand({
      distanceMeters: 10000, targetSeconds: 3000, ...override,
    } as Parameters<typeof createRacePaceBand>[0])).toBeNull();
  });
});
