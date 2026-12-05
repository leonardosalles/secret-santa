import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const admin = '4BLEK67LGLBqGHXZUafB';
function load({ testMode = false, fail = false } = {}) {
  const records = new Map([
    ['users/alice', { name: 'Alice', picked: 'bob', passwordHash: 'hash', preferences: ['book'] }],
    ['users/bob', { name: 'Bob', picked: 'alice' }],
    ['editions/2026/draws/secret', { version: 2 }],
    ['editions/2026/teamDraws/one', { teams: ['Alfa'] }],
    ['editions/2026/starterDraws/one', { participantId: 'alice' }],
  ]);
  const deletedField = Symbol('deleteField');
  let reads = 0;
  let commits = 0;
  const exports = {};
  const { outputText } = ts.transpileModule(readFileSync('src/lib/reset-picked.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 } });
  runInNewContext(outputText, { exports, require: id => {
    if (id === './firebase') return { db: {} };
    if (id === './app-config') return { APP_YEAR: '2026', IS_TEST_MODE: testMode, runFirebaseWrite: async write => { if (!testMode) await write(); } };
    if (id === 'firebase/firestore') return {
      collection: () => 'users', doc: (_db, ...parts) => parts.join('/'), deleteField: () => deletedField, serverTimestamp: () => 'server-time',
      getDocsFromServer: async () => { reads++; return { size: 2, docs: ['users/alice', 'users/bob'].map(ref => ({ ref })) }; },
      runTransaction: async (_db, callback) => {
        const operations = [];
        await callback({
          get: async ref => ({ ref, exists: () => records.has(ref) }),
          update: (ref, fields) => operations.push(() => {
            const data = { ...records.get(ref) };
            for (const [key, value] of Object.entries(fields)) { if (value === deletedField) delete data[key]; else data[key] = value; }
            records.set(ref, data);
          }),
          delete: ref => operations.push(() => records.delete(ref)),
          set: (ref, fields) => operations.push(() => records.set(ref, fields)),
        });
        if (fail) throw new Error('permission-denied');
        operations.forEach(operation => operation());
        commits++;
      },
    };
    throw new Error(`Unexpected module ${id}`);
  } });
  return { reset: exports.resetPicked, records, reads: () => reads, commits: () => commits };
}

test('only the organizer can invoke reset; other accounts cannot even read Firebase', async () => {
  for (const id of [null, '', 'alice']) {
    const state = load();
    await assert.rejects(state.reset(id), /organizador/);
    assert.equal(state.reads(), 0);
    assert.equal(state.commits(), 0);
  }
});
test('organizer reset clears all picks and keeps the legacy guard marker while preserving profiles and gincana', async () => {
  const state = load();
  assert.equal(await state.reset(admin), 2);
  assert.equal(state.commits(), 1);
  assert.deepEqual(state.records.get('users/alice'), { name: 'Alice', passwordHash: 'hash', preferences: ['book'] });
  assert.deepEqual(state.records.get('users/bob'), { name: 'Bob' });
  assert.equal(state.records.get('editions/2026/draws/secret').mode, 'individual');
  assert.deepEqual(state.records.get('editions/2026/teamDraws/one'), { teams: ['Alfa'] });
  assert.deepEqual(state.records.get('editions/2026/starterDraws/one'), { participantId: 'alice' });
});
test('test mode does not access Firebase and failed reset preserves original results', async () => {
  const preview = load({ testMode: true });
  assert.equal(await preview.reset(admin), 0);
  assert.equal(preview.reads(), 0);
  const state = load({ fail: true });
  await assert.rejects(state.reset(admin), /permission-denied/);
  assert.equal(state.records.get('users/alice').picked, 'bob');
  assert.equal(state.records.get('users/bob').picked, 'alice');
  assert.equal(state.records.has('editions/2026/draws/secret'), true);
});
