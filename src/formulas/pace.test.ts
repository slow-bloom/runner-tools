import { describe, expect, it } from 'vitest';
import {
  calculateDistance,
  calculatePace,
  calculateTime,
  calculateTreadmillSettings,
  calculateTrackSplits,
  convertPace,
  solvePace,
} from './pace.js';
import { formatTrackTime } from '../utils/format.js';

describe('Track split targets', () => {
  it('includes the final partial lap for 1000 meters in four minutes', () => {
    expect(calculateTrackSplits(1000, 240, 400)).toEqual({
      splitSeconds: 96,
      fullSplits: 2,
      remainderMeters: 200,
      splits: [
        { distanceMeters: 400, segmentMeters: 400, elapsedSeconds: 96, segmentSeconds: 96, finish: false },
        { distanceMeters: 800, segmentMeters: 400, elapsedSeconds: 192, segmentSeconds: 96, finish: false },
        { distanceMeters: 1000, segmentMeters: 200, elapsedSeconds: 240, segmentSeconds: 48, finish: true },
      ],
    });
  });

  it('does not duplicate an exact finish or require multiple laps', () => {
    expect(calculateTrackSplits(1600, 360, 400)?.splits).toHaveLength(4);
    expect(calculateTrackSplits(200, 30, 200)?.splits).toEqual([
      { distanceMeters: 200, segmentMeters: 200, elapsedSeconds: 30, segmentSeconds: 30, finish: true },
    ]);
  });

  it('preserves hundredths and avoids cumulative rounding drift', () => {
    const result = calculateTrackSplits(1500, 245.75, 400)!;
    expect(formatTrackTime(result.splitSeconds)).toBe('1:05.53');
    expect(result.splits.map(split => formatTrackTime(split.elapsedSeconds))).toEqual([
      '1:05.53', '2:11.07', '3:16.60', '4:05.75',
    ]);
    expect(result.splits.at(-1)?.segmentSeconds).toBe(49.15);
    expect(result.splits.reduce((total, split) => total + Math.round(split.segmentSeconds * 100), 0)).toBe(24575);
  });

  it('handles stopwatch rollover without showing 60 seconds', () => {
    expect(formatTrackTime(59.999)).toBe('1:00');
    expect(formatTrackTime(96)).toBe('1:36');
    expect(formatTrackTime(90.5)).toBe('1:30.50');
    expect(formatTrackTime(NaN)).toBe('—');
  });

  it.each([
    [0, 240, 400], [99, 30, 50], [10001, 3000, 400], [1000.5, 240, 400],
    [1000, 0, 400], [1000, NaN, 400], [1000, Infinity, 400], [1000, 240.001, 400],
    [1000, 10, 400], [1000, 3601, 400], [1000, 240, 0], [1000, 240, 49],
    [1000, 240, 1200], [1000, 240, 400.5], [NaN, 240, 400], [1000, 240, Infinity],
  ])('rejects invalid distance, time or split: %j', (distance, time, split) => {
    expect(calculateTrackSplits(distance, time, split)).toBeNull();
  });
});

describe('treadmill console settings', () => {
  it('distinguishes a rounded setting that misses the goal from one that beats it', () => {
    expect(calculateTreadmillSettings(5000, 1800, 'mph')?.settings).toEqual([
      { speed: 6.2, finishSeconds: 1804 },
      { speed: 6.3, finishSeconds: 1775 },
    ]);
  });

  it('returns a single setting when the goal is exactly selectable', () => {
    expect(calculateTreadmillSettings(5000, 1800, 'km/h')?.settings).toEqual([
      { speed: 10, finishSeconds: 1800 },
    ]);
    expect(calculateTreadmillSettings(1609.344 * 7.1, 3600, 'mph')?.settings).toEqual([
      { speed: 7.1, finishSeconds: 3600 },
    ]);
  });

  it('rejects invalid goals instead of returning meaningless settings', () => {
    expect(calculateTreadmillSettings(NaN, 1800, 'mph')).toBeNull();
    expect(calculateTreadmillSettings(5000, 0, 'km/h')).toBeNull();
  });
});

describe('Pace Pure Formulas', () => {
  it('calculates pace accurately', () => {
    // 10K in 45:00 (2700s) -> 270s/km (4:30 /km)
    const pace = calculatePace(10, 2700);
    expect(pace).toBe(270);
  });

  it('calculates total time accurately', () => {
    // 10K at 270s/km -> 2700s (45:00)
    const time = calculateTime(10, 270);
    expect(time).toBe(2700);
  });

  it('calculates distance accurately', () => {
    // 2700s at 270s/km -> 10 km
    const dist = calculateDistance(2700, 270);
    expect(dist).toBe(10);
  });

  it('rejects unphysiological, zero, or negative inputs with null', () => {
    expect(calculatePace(0, 2700)).toBeNull();
    expect(calculatePace(10, -50)).toBeNull();
    expect(calculatePace(10, 10)).toBeNull(); // 1 s/km is unphysiological sprint
    expect(calculateTime(0, 300)).toBeNull();
    expect(calculateDistance(300, 0)).toBeNull();
  });
});

describe('Pace Converter', () => {
  it('converts min/km pace into speeds and imperial pace', () => {
    // 5:00 min/km = 300s
    const res = convertPace({ paceSeconds: 300, paceUnit: 'km' });
    expect(res).not.toBeNull();
    expect(res!.paceKmFormatted).toBe('5\'00"');
    expect(res!.speedKmh).toBe(12.0);
    expect(res!.speedMph).toBeCloseTo(7.46, 1);
    expect(res!.paceMiFormatted).toBe('8\'03"');

    // Check estimated race finish splits
    expect(res!.splits).toHaveLength(4);
    expect(res!.splits[0].distanceKey).toBe('k5');
    expect(res!.splits[0].timeFormatted).toBe('25:00');
    expect(res!.splits[3].distanceKey).toBe('marathon');
    expect(res!.splits[3].timeFormatted).toBe('3:30:59');
  });

  it('converts treadmill speeds (km/h and mph) into accurate paces', () => {
    const fromKmh = convertPace({ speedKmh: 12.0 });
    expect(fromKmh).not.toBeNull();
    expect(fromKmh!.paceKmFormatted).toBe('5\'00"');

    const fromMph = convertPace({ speedMph: 7.45645 });
    expect(fromMph).not.toBeNull();
    expect(fromMph!.paceKmFormatted).toBe('5\'00"');
  });

  it('supports localized split labels in Chinese', () => {
    const resZh = convertPace({ paceSeconds: 300, paceUnit: 'km' }, { locale: 'zh' });
    expect(resZh).not.toBeNull();
    expect(resZh!.splits[0].distanceLabel).toContain('5 公里');
    expect(resZh!.splits[3].distanceLabel).toContain('全程马拉松');
  });
});

describe('Pace Solver', () => {
  it('solves pace given distance and time', () => {
    const res = solvePace({ distance: 10, timeSeconds: 2700, unit: 'km' });
    expect(res).not.toBeNull();
    expect(res!.solvedField).toBe('pace');
    expect(res!.paceSeconds).toBe(270);
    expect(res!.paceFormatted).toBe('4\'30"');
    expect(res!.finishTable).toHaveLength(4);
    // Offset 0 should equal exactly target time for 10K
    const k10 = res!.finishTable.find((t) => t.distanceKey === 'k10')!;
    expect(k10.times[2].timeFormatted).toBe('45:00');
  });

  it('solves time given distance and pace', () => {
    const res = solvePace({ distance: 42.195, paceSeconds: 300, unit: 'km' });
    expect(res).not.toBeNull();
    expect(res!.solvedField).toBe('time');
    expect(res!.timeFormatted).toBe('3:30:59');
  });

  it('solves distance given time and pace', () => {
    const res = solvePace({ timeSeconds: 3600, paceSeconds: 300, unit: 'km' });
    expect(res).not.toBeNull();
    expect(res!.solvedField).toBe('distance');
    expect(res!.distance).toBe(12);
  });

  it('rejects ambiguous inputs (not exactly 2 inputs) with null', () => {
    expect(solvePace({ distance: 10 })).toBeNull();
    expect(solvePace({ distance: 10, paceSeconds: 300, timeSeconds: 3000 })).toBeNull();
    expect(solvePace({})).toBeNull();
  });

  it('rejects calls where a third input is supplied, even if invalid or zero', () => {
    // Exactly two defined parameters must be supplied; third must not be silently overwritten
    expect(solvePace({ distance: 10, paceSeconds: 300, timeSeconds: 0 })).toBeNull();
    expect(solvePace({ distance: 10, paceSeconds: 300, timeSeconds: -50 })).toBeNull();
    expect(solvePace({ distance: 10, paceSeconds: 300, timeSeconds: NaN })).toBeNull();
    // Genuinely omitted third parameter (null or undefined) solves correctly
    const solved = solvePace({ distance: 10, paceSeconds: 300, timeSeconds: null });
    expect(solved).not.toBeNull();
    expect(solved!.timeSeconds).toBe(3000);
  });

  it('enforces distance bounds [0.01, 10000] on both supplied and calculated distances', () => {
    expect(calculatePace(0.001, 300)).toBeNull();
    expect(calculateTime(0.001, 300)).toBeNull();
    expect(calculateDistance(300, 3600000)).toBeNull(); // dist < 0.01

    expect(solvePace({ distance: 0.001, paceSeconds: 300 })).toBeNull();
    expect(solvePace({ distance: 10001, paceSeconds: 300 })).toBeNull();
    // Calculated distance exceeding 10000 is rejected
    expect(solvePace({ timeSeconds: 36000000, paceSeconds: 3000 })).toBeNull();
  });

  it('supports minimum-distance round trips with floating-point tolerance', () => {
    // calculateTime(0.01, 205) returns 2.05
    const time = calculateTime(0.01, 205);
    expect(time).toBe(2.05);

    // 2.05 / 205 in IEEE-754 produces 0.009999999999999998; tolerance and normalization should yield 0.01
    const dist = calculateDistance(2.05, 205);
    expect(dist).toBe(0.01);

    // solvePace with time 2.05 and pace 205 must solve distance without rejecting boundary
    const solved = solvePace({ timeSeconds: 2.05, paceSeconds: 205 });
    expect(solved).not.toBeNull();
    expect(solved!.solvedField).toBe('distance');
    expect(solved!.distance).toBe(0.01);
  });

  it('preserves valid supplied distances and accepts boundary pace calculations', () => {
    // 1.01 - 1 produces 0.010000000000000009 in IEEE-754
    const distance = 1.01 - 1;
    const timeSeconds = distance * 3600;

    const pace = calculatePace(distance, timeSeconds);
    expect(pace).not.toBeNull();
    expect(pace).toBeLessThanOrEqual(3600);
    expect(pace).toBeGreaterThanOrEqual(60);

    const solved = solvePace({ distance, timeSeconds });
    expect(solved).not.toBeNull();
    expect(solved!.solvedField).toBe('pace');
    expect(solved!.paceSeconds).toBeLessThanOrEqual(3600);
  });

  it('explicitly represents unsupported finish table offsets with null and em-dash without silent clamping', () => {
    // paceSeconds 60: offsets -10 and -5 would result in 50s and 55s (< 60s minimum)
    const res = solvePace({ distance: 5, paceSeconds: 60, unit: 'km' });
    expect(res).not.toBeNull();
    const k5 = res!.finishTable.find((t) => t.distanceKey === 'k5')!;
    // Offset -10
    expect(k5.times[0].offsetSecs).toBe(-10);
    expect(k5.times[0].paceSecs).toBeNull();
    expect(k5.times[0].timeSeconds).toBeNull();
    expect(k5.times[0].timeFormatted).toBe('—');
    // Offset -5
    expect(k5.times[1].offsetSecs).toBe(-5);
    expect(k5.times[1].paceSecs).toBeNull();
    expect(k5.times[1].timeSeconds).toBeNull();
    expect(k5.times[1].timeFormatted).toBe('—');
    // Offset 0 (valid at 60s/km)
    expect(k5.times[2].offsetSecs).toBe(0);
    expect(k5.times[2].paceSecs).toBe(60);
    expect(k5.times[2].timeSeconds).toBe(300);
    expect(k5.times[2].timeFormatted).toBe('5:00');
  });

  it('resolves unit strings and distance formatting through the locale dictionary', () => {
    const resZh = solvePace({ distance: 10, paceSeconds: 300, lang: 'zh' });
    expect(resZh).not.toBeNull();
    expect(resZh!.distanceFormatted).toBe('10 公里');

    const resCustom = solvePace({
      distance: 10,
      paceSeconds: 300,
      // @ts-expect-error test deep partial override
      lang: { pace: { units: { km: 'kilo' } } },
    });
    expect(resCustom).not.toBeNull();
    expect(resCustom!.distanceFormatted).toBe('10 kilo');
  });
});
