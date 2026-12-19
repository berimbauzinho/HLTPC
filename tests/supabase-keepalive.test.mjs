import test from 'node:test';
import assert from 'node:assert/strict';
import keepalive, { config } from '../netlify/functions/supabase-keepalive.mjs';

test('supabase keepalive exports a 3-day cron schedule', () => {
  assert.equal(config.schedule, '0 12 */3 * *');
});

test('supabase keepalive skips cleanly when storage provider is not supabase', async () => {
  const previousStorage = process.env.HLTPC_STORAGE;
  process.env.HLTPC_STORAGE = 'local';
  try {
    const response = await keepalive();
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'skipped');
  } finally {
    if (previousStorage === undefined) delete process.env.HLTPC_STORAGE;
    else process.env.HLTPC_STORAGE = previousStorage;
  }
});
