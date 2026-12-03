import assert from 'node:assert/strict';
import { driverReading } from '../src/views/driver-display.ts';
assert.equal(driverReading('max_180m', -5), '3-hour peak X-ray flux: 1.00e-5 W/m²');
assert.equal(driverReading('mean_360m', -6), '6-hour geometric mean X-ray flux: 1.00e-6 W/m²');
assert.equal(driverReading('mean_720m', -7), '12-hour geometric mean X-ray flux: 1.00e-7 W/m²');
assert.equal(driverReading('unknown_nonflux', .8), 'Additional model input');
console.log('Recorded long-channel peak and geometric means correctly invert log10; unknown features get no invented units.');
