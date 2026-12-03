import { Vector3 } from 'three';

/** Pose uses world coordinates for both endpoints, never an angular interpolation. */
export class CameraFlight {
  readonly position = new Vector3();
  readonly target = new Vector3();
  private startPosition = new Vector3();
  private startTarget = new Vector3();
  private start: number | null = null;
  get active() { return this.start !== null; }
  begin(time: number) {
    this.start = time;
    this.startPosition.copy(this.position);
    this.startTarget.copy(this.target);
  }
  cancel() { this.start = null; }
  sample(time: number, destination: Vector3, aim: Vector3) {
    const t = this.start === null ? 1 : Math.max(0, Math.min(1, (time - this.start) / 1050));
    const eased = t * t * (3 - 2 * t);
    this.position.lerpVectors(this.startPosition, destination, eased);
    this.target.lerpVectors(this.startTarget, aim, eased);
    if (t === 1) this.cancel();
  }
}
