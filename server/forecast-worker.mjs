// Entrena en un hilo aparte para no frenar al servidor (tarda unos 10 segundos).
import { parentPort } from 'node:worker_threads';
import { openDb, json } from './db.mjs';
import { buildForecast, forecastKey } from './forecast.mjs';
import { setMeta } from './ucdp.mjs';
const db = openDb(), key = forecastKey(db);
setMeta(db, 'forecast', JSON.stringify({ key, ...buildForecast(db, json('data/validation.json')) }));
db.close();
parentPort.postMessage('listo');
