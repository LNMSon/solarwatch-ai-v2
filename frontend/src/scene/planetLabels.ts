import {Vector3,type Camera} from 'three';

type Label = {node: HTMLSpanElement; point: Vector3; i: number};

/** Keep the selected planet and Earth legible before placing other labels. */
export class PlanetLabels {
  private readonly labels: Label[] = [];
  private readonly projected = new Vector3();
  private readonly usedX = new Float32Array(8);
  private readonly usedY = new Float32Array(8);

  add(host: HTMLElement, name: string, point: Vector3, i: number) {
    const node = document.createElement('span');
    node.className = 'planet-label';
    node.textContent = name;
    host.append(node);
    this.labels.push({node,point,i});
  }

  order(selected: number) {
    this.labels.sort((a,b) => Number(b.i === selected) - Number(a.i === selected) || Number(b.i === 2) - Number(a.i === 2));
  }

  render(camera: Camera, w: number, h: number, selected: number, elapsed: number, arrivals: number[], enabled: boolean) {
    const {projected,usedX,usedY}=this;
    let count = 0;
    for (const {node,point,i} of this.labels) {
      const q = projected.copy(point).project(camera);
      node.dataset.selected = String(i === selected);
      node.dataset.hit = String((i === 2 || i === selected) && elapsed >= arrivals[i]);
      const px = (q.x + 1) * w / 2, py = (1 - q.y) * h / 2;
      const x = px + 76 <= w ? px + 7 : Math.max(0, px - 76);
      let y = Math.max(0, py - 17);
      node.hidden = !enabled || q.z > 1 || q.z < -1 || px < 0 || px > w || py < 0 || py > h;
      if (node.hidden) continue;
      for (let j=0; j<count; j++) {
        if (Math.abs(usedX[j] - x) < 69 && Math.abs(usedY[j] - y) < 18) {
          y = usedY[j] + 18;
          j = -1;
        }
      }
      if (y > h - 18) { node.hidden = true; continue; }
      usedX[count] = x;
      usedY[count++] = y;
      node.style.transform = `translate(${x}px,${y}px)`;
    }
  }

  dispose() {
    for(const {node} of this.labels) node.remove();
    this.labels.length=0;
  }
}
