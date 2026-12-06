// 由導覽模擬算出配樂與審片用的時間點，寫進 ../gearbox-film/timeline.json 與 engine.json。
//   node sims/gearbox-shared/timeline.mjs
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DURATION, TOUR} from './script.js';
import {simulateTour} from './tour.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILM = path.join(HERE, '../gearbox-film');
const {frames, engage, clicks} = simulateTour({fps: 60});
fs.writeFileSync(path.join(FILM, 'timeline.json'), JSON.stringify({duration: DURATION, fps: 60, clicks, engage, explode: TOUR.filter(([, a]) => a === 'explode').map(([t]) => t)}));
// 引擎轉速與離合器，每秒 20 筆（配樂的引擎低鳴跟著它）
const rate = 20;
const samples = [];
for (let k = 0; k < DURATION * rate; k++) {
  const f = frames[Math.min(frames.length - 1, Math.round((k / rate) * 60))];
  samples.push([Math.round(f.snap.nEng), +f.snap.clutch.toFixed(2), +f.throttle.toFixed(2)]);
}
fs.writeFileSync(path.join(FILM, 'engine.json'), JSON.stringify({rate, fields: ['rpm', 'clutch', 'throttle'], samples}));
console.log(`clicks ${clicks.length}, engages ${engage.map((t) => t.toFixed(2)).join(' ')}`);
