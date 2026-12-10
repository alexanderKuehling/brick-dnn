// node c2.mjs "label|#fg|#bg" ...
import { cr } from './contrast.mjs';
for (const a of process.argv.slice(2)) {
  const [l, f, b] = a.split('|');
  console.log(l.padEnd(42), cr(f, b).toFixed(2));
}
