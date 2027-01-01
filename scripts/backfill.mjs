import { openDb } from '../server/db.mjs';
import { pending, ingest } from '../server/gdelt.mjs';
const db = openDb(), list = pending(db), t = Date.now();
console.log('archivos pendientes:', list.length);
let last = 0;
console.log(await ingest(db, list, { onProgress: (p) => { if (p.done - last >= 250) { last = p.done; console.log(p.done, '/', p.total); } } }), ((Date.now() - t) / 1000).toFixed(0) + ' s');
