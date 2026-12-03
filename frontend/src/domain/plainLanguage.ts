import type { Forecast } from '../types/solarwatch';
/** A flux class is an observation. Only a current, admitted forecast can describe future chance. */
export function outlookTakeaway(f: Forecast, current: boolean): string {
  if (f.status === 'ok' && current && f.risk === 'Low') {
    return 'Low chance of a strong flare: a new reported M1+ onset anywhere on the Sun in six hours.';
  }
  return 'Target: a new reported M1+ onset anywhere on the Sun in six hours.';
}
