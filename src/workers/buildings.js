// Main-thread client: runs building tasks in a Web Worker, or inline where Worker is missing (tests, Node).
import { tasks } from './buildingTasks.js';

let worker = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./buildings.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: { id, result, error } }) => {
    const call = pending.get(id);
    if (!call) return;
    pending.delete(id);
    if (error !== undefined) call.reject(new Error(error));
    else call.resolve(result);
  };
  worker.onerror = (event) => {
    // A crashed or unloadable worker fails every open call; the next call starts a fresh worker.
    const error = new Error(event.message || 'The building worker stopped unexpectedly.');
    for (const call of pending.values()) call.reject(error);
    pending.clear();
    worker.terminate();
    worker = null;
  };
  return worker;
}

function run(fn, args) {
  if (typeof Worker === 'undefined') return tasks[fn](...args);
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, fn, args });
  });
}

export async function loadMicrosoftBuildings(area) {
  return run('loadMicrosoftBuildings', [area]);
}

export async function analyzeBuildings(features, area, { microsoft } = {}) {
  return run('analyzeBuildings', [features, area, { microsoft }]);
}
