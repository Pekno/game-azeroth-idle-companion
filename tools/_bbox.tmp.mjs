import { PNG } from 'pngjs';
import fs from 'node:fs';
const [file, cell] = [process.argv[2], +process.argv[3]];
const p = PNG.sync.read(fs.readFileSync(file));
for (let cy = 0; cy < p.height; cy += cell) for (let cx = 0; cx < p.width; cx += cell) {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = cy; y < Math.min(cy + cell, p.height); y++) for (let x = cx; x < Math.min(cx + cell, p.width); x++) {
    if (p.data[(y * p.width + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  if (x1 >= 0) console.log(`cell ${cx},${cy}: [${x0}, ${y0}, ${x1 - x0 + 1}, ${y1 - y0 + 1}]`);
}
