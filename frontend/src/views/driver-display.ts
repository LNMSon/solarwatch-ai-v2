// pipeline/features.py computes these statistics after taking log10(XRS-B in W/m²).
// Inverting the arithmetic mean in log space gives a geometric mean, not a class.
const labels: Record<string,string> = {
  max_180m: '3-hour peak X-ray flux', mean_360m: '6-hour geometric mean X-ray flux',
  mean_720m: '12-hour geometric mean X-ray flux',
};
export function driverReading(key: string, value: number) {
  return Object.hasOwn(labels,key) ? `${labels[key]}: ${(10 ** value).toExponential(2)} W/m²` : 'Additional model input';
}
export function reasonText(reason: string | null) {
  if (reason === 'Insufficient recent XRS-B coverage') return 'Too few recent X-ray readings were available to issue an outlook.';
  if (reason === 'No qualified operational model') return 'No qualified forecast model was available.';
  if (reason?.startsWith('Observation-only cycle')) return 'Observations were updated without issuing a new forecast.';
  return 'No probability was issued for this bulletin.';
}
