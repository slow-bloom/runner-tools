import { type PaceUnit } from '../types/index.js';
import { calculatePace, KM_PER_MILE } from './pace.js';

export interface RacePaceBandParams {
  distanceMeters: number;
  targetSeconds: number;
  unit?: PaceUnit;
  checkpointInterval?: 1 | 5;
  strategy?: 'even' | 'negative';
}

export interface RacePaceBandSplit {
  distance: number;
  elapsedSeconds: number;
  segmentSeconds: number;
  finish: boolean;
}

export interface RacePaceBandResult {
  distance: number;
  unit: PaceUnit;
  paceSeconds: number;
  targetSeconds: number;
  strategy: 'even' | 'negative';
  splits: RacePaceBandSplit[];
}

/** Cumulative race-clock targets; negative splits allocate 51% / 49% to equal halves. */
export function createRacePaceBand({
  distanceMeters,
  targetSeconds,
  unit = 'km',
  checkpointInterval = 1,
  strategy = 'even',
}: RacePaceBandParams): RacePaceBandResult | null {
  if (
    ![5000, 10000, 21097.5, 42195].includes(distanceMeters) ||
    !Number.isSafeInteger(targetSeconds) || targetSeconds <= 0 ||
    (unit !== 'km' && unit !== 'mi') ||
    (checkpointInterval !== 1 && checkpointInterval !== 5) ||
    (strategy !== 'even' && strategy !== 'negative')
  ) return null;

  const distanceKm = distanceMeters / 1000;
  if (calculatePace(distanceKm, targetSeconds) === null) return null;
  const distance = distanceKm / (unit === 'mi' ? KM_PER_MILE : 1);
  const splits: RacePaceBandSplit[] = [];
  let previousSeconds = 0;

  function addSplit(checkpoint: number, finish: boolean) {
    const progress = checkpoint / distance;
    const timeFraction = strategy === 'even' ? progress
      : progress <= 0.5 ? progress * 1.02 : 0.51 + (progress - 0.5) * 0.98;
    const elapsedSeconds = finish ? targetSeconds : Math.round(targetSeconds * timeFraction);
    splits.push({
      distance: checkpoint,
      elapsedSeconds,
      segmentSeconds: elapsedSeconds - previousSeconds,
      finish,
    });
    previousSeconds = elapsedSeconds;
  }

  for (let checkpoint = checkpointInterval; checkpoint < distance - 1e-9; checkpoint += checkpointInterval) {
    addSplit(checkpoint, false);
  }
  addSplit(distance, true);

  return { distance, unit, paceSeconds: targetSeconds / distance, targetSeconds, strategy, splits };
}
