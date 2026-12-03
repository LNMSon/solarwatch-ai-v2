import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CameraFlight } from '../src/scene/cameraController.ts';

const flight = new CameraFlight();
const start = new Vector3(2, 4, 8), aim = new Vector3(-4, 4, 2);
const end = new Vector3(18, 12, -8), endAim = new Vector3(4, -4, 18);
flight.sample(0,start,aim);
flight.begin(100);
for (const [elapsed, fraction] of [[0,0],[262.5,.15625],[525,.5],[787.5,.84375],[1050,1]]) {
  flight.sample(100+elapsed,end,endAim);
  assert(flight.position.distanceTo(start.clone().lerp(end,fraction)) < 1e-10);
  assert(flight.target.distanceTo(aim.clone().lerp(endAim,fraction)) < 1e-10);
  assert.equal(flight.active,elapsed < 1050);
}
flight.begin(2000);
flight.sample(2200,start,aim);
const position = flight.position.clone(), target = flight.target.clone();
flight.cancel();
assert.equal(flight.active,false);
assert(flight.position.equals(position) && flight.target.equals(target),'cancel retains both displayed endpoints');
console.log('PASS: 1050 ms eased world position and aim, no overshoot, interrupt retains pose');
