// node:test ve node:assert/strict karşılığı, yalnız test/index.html için.
export const results = [];
const queue = [];
export default function test(name, fn) { queue.push([name, fn]); }
export async function run() {
  for (const [name, fn] of queue) try { await fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: e.message }); }
  return results;
}
