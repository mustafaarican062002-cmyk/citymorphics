import { tasks } from './buildingTasks.js';

self.onmessage = async ({ data: { id, fn, args } }) => {
  try {
    self.postMessage({ id, result: await tasks[fn](...args) });
  } catch (error) {
    self.postMessage({ id, error: error?.message || String(error) });
  }
};
