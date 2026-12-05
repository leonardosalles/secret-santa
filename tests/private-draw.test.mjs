import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';

function load(path) {
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 } });
  const exports = {};
  runInNewContext(outputText, { exports, crypto: webcrypto, TextEncoder, TextDecoder, Uint8Array, Uint32Array, btoa, atob });
  return exports;
}
const crypto = load('src/utils/crypto.ts');
const draw = load('src/utils/draw.ts');
let alice;
let bob;
test('private keys are sealed with the participant password and cannot use the public password hash', async () => {
  alice = await crypto.createDrawIdentity('alice strong password', 'alice');
  bob = await crypto.createDrawIdentity('bob strong password', 'bob');
  assert.equal(await crypto.unlockDrawIdentity('alice strong password', 'alice', alice.identity.privateKey), alice.sessionKey);
  await assert.rejects(crypto.unlockDrawIdentity('wrong password', 'alice', alice.identity.privateKey));
  await assert.rejects(crypto.unlockDrawIdentity(await crypto.sha256('alice strong password'), 'alice', alice.identity.privateKey));
  await assert.rejects(crypto.unlockDrawIdentity('alice strong password', 'bob', alice.identity.privateKey));
});

test('only the intended participant decrypts, and the year and owner are bound to the ciphertext', async () => {
  const sealed = await crypto.encryptPicked(alice.identity.publicKey, 'bob', 'alice', '2026');
  assert.equal(await crypto.decryptPicked(alice.sessionKey, sealed, 'alice', '2026'), 'bob');
  await assert.rejects(crypto.decryptPicked(bob.sessionKey, sealed, 'alice', '2026'));
  await assert.rejects(crypto.decryptPicked(alice.sessionKey, sealed, 'bob', '2026'));
  await assert.rejects(crypto.decryptPicked(alice.sessionKey, sealed, 'alice', '2027'));
  const nextYear = { ...sealed, year: '2027' };
  await assert.rejects(crypto.decryptPicked(alice.sessionKey, nextYear, 'alice', '2027'));
  const second = await crypto.encryptPicked(alice.identity.publicKey, 'bob', 'alice', '2026');
  assert.notEqual(sealed.ciphertext, second.ciphertext);
  const tampered = { ...sealed, ciphertext: (sealed.ciphertext[0] === 'A' ? 'B' : 'A') + sealed.ciphertext.slice(1) };
  await assert.rejects(crypto.decryptPicked(alice.sessionKey, tampered, 'alice', '2026'));
});

test('password hashes use independent salts and keep legacy login compatibility', async () => {
  const password = 'a strong example password';
  const first = await crypto.hashPassword(password);
  assert.notEqual(first, await crypto.hashPassword(password));
  assert.equal(await crypto.verifyPassword(password, first), true);
  assert.equal(await crypto.verifyPassword('wrong password', first), false);
  assert.equal(await crypto.verifyPassword(password, await crypto.sha256(password)), true);
  assert.equal(await crypto.verifyPassword(password, 'invalid'), false);
});

test('complete assignments have no self-picks or duplicates, including two-person groups', () => {
  for (let size = 2; size <= 25; size++) {
    const ids = Array.from({ length: size }, (_, i) => String(i));
    for (let attempt = 0; attempt < 10; attempt++) {
      const assignments = draw.assignParticipants(ids);
      assert.equal(Object.keys(assignments).length, size);
      assert.equal(new Set(Object.values(assignments)).size, size);
      for (const id of ids) assert.notEqual(assignments[id], id);
    }
  }
});

test('migration preserves legacy results or refuses to modify conflicting ones', () => {
  const assignments = draw.assignParticipants(['a', 'b', 'c', 'd'], { a: 'b', b: 'c' });
  assert.equal(assignments.a, 'b');
  assert.equal(assignments.b, 'c');
  assert.equal(new Set(Object.values(assignments)).size, 4);
  assert.throws(() => draw.assignParticipants(['a', 'b', 'c'], { a: 'b', c: 'b' }));
  assert.throws(() => draw.assignParticipants(['a', 'b', 'c'], { a: 'b', b: 'a' }));
  assert.throws(() => draw.assignParticipants(['a']));
});

function loadPrivateDraw({ testMode = false, missingKey = false, failEncryption = false, source = 'src/lib/secret-draw.ts' } = {}) {
  const records = new Map([
    ['users/alice', { name: 'Alice', drawIdentity: { publicKey: 'public-alice' } }],
    ['users/bob', { name: 'Bob', ...(missingKey ? {} : { drawIdentity: { publicKey: 'public-bob' } }) }],
  ]);
  let writes = 0;
  const snapshot = (reference) => {
    const path = typeof reference === 'string' ? reference : reference.path;
    const id = path.split('/').at(-1);
    return { id, ref: { path, id }, exists: () => records.has(path), data: () => records.get(path) };
  };
  const firestore = {
    collection: (_db, ...parts) => parts.join('/'),
    doc: (_db, ...parts) => ({ path: parts.join('/'), id: parts.at(-1) }),
    getDocsFromServer: async () => ({ docs: [...records.keys()].filter(path => path.startsWith('users/')).map(snapshot) }),
    serverTimestamp: () => 'server-time',
    runTransaction: async (_db, callback) => {
      const pending = [];
      const result = await callback({
        get: async (path) => snapshot(path),
        update: (ref, values) => pending.push([ref.path, { ...records.get(ref.path), ...values }]),
        set: (ref, values) => pending.push([ref.path, values]),
      });
      for (const [path, values] of pending) { records.set(path, values); writes++; }
      return result;
    },
  };
  const { outputText } = ts.transpileModule(readFileSync(source, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 } });
  const exports = {};
  runInNewContext(outputText, { exports, require: (id) => {
    if (id === 'firebase/firestore') return firestore;
    if (id === './firebase') return { db: {} };
    if (id === './app-config') return { IS_TEST_MODE: testMode, APP_YEAR: '2026' };
    if (id === '@/utils/draw') return draw;
    if (id === '@/utils/crypto') return { encryptPicked: async (_key, _target, owner, year) => {
      if (failEncryption) throw new Error('Encryption failed');
      return { version: 1, algorithm: 'RSA-OAEP-256', year, ciphertext: `opaque-${owner}` };
    } };
    throw new Error(`Unexpected module: ${id}`);
  } });
  return { records, exports, writes: () => writes };
}

test('each click writes only the caller and repeat clicks do not write again', async () => {
  const { exports, records, writes } = loadPrivateDraw({ missingKey: true });
  const bobBefore = JSON.stringify(records.get('users/bob'));
  assert.equal(await exports.getOrCreatePrivateDraw('alice'), 'bob');
  assert.equal(writes(), 2);
  assert.equal(JSON.stringify(records.get('users/bob')), bobBefore);
  assert.equal(records.get('editions/2026/draws/secret').mode, 'individual');
  assert.equal(await exports.getOrCreatePrivateDraw('alice'), 'bob');
  assert.equal(writes(), 2);
  assert.equal(await exports.getOrCreatePrivateDraw('bob'), 'alice');
  assert.equal(writes(), 3);
});

test('own encrypted result is reused but unknown encrypted recipients block a new draw', async () => {
  const legacy = { version: 1, year: '2026', ciphertext: 'saved' };
  const state = loadPrivateDraw({ missingKey: true });
  state.records.set('users/alice', { picked: legacy });
  state.records.set('editions/2026/draws/secret', { mode: 'individual' });
  assert.equal(await state.exports.getOrCreatePrivateDraw('alice'), legacy);
  await assert.rejects(state.exports.getOrCreatePrivateDraw('bob'), /cifrados/);
  assert.equal(state.writes(), 0);
});

test('legacy plaintext assignments are preserved when starting an edition', async () => {
  const state = loadPrivateDraw({ missingKey: true });
  state.records.set('users/alice', { picked: 'bob' });
  assert.equal(await state.exports.getOrCreatePrivateDraw('bob'), 'alice');
  assert.equal(state.records.get('users/alice').picked, 'bob');
});

test('the restricted giver never picks the blocked recipient, and the reverse stays allowed', () => {
  const giver = 'ByICHJ4DA4HADN3LRRom';
  const blocked = 'qDcdpiWIDJPX6Ut1QGZA';
  const ids = [giver, blocked, 'third', 'fourth'];
  for (let i = 0; i < 100; i++) {
    const assignments = draw.assignParticipants(ids);
    assert.notEqual(assignments[giver], blocked);
    assert.equal(new Set(Object.values(assignments)).size, ids.length);
    for (const id of ids) assert.notEqual(assignments[id], id);
  }
  assert.equal(draw.canPickSecret(giver, blocked), false);
  assert.equal(draw.canPickSecret(blocked, giver), true);
  assert.equal(draw.assignParticipants(ids, { [blocked]: giver })[blocked], giver);
  assert.throws(() => draw.assignParticipants(ids, { [giver]: blocked }));
  assert.throws(() => draw.assignParticipants([giver, blocked]));
  assert.throws(() => draw.assignParticipants([giver, blocked, 'third'], { third: giver }));
});

test('individual clicks finish in any order without duplicate recipients or writing ahead', async () => {
  const ids = ['alice', 'bob', 'third', 'fourth', 'ByICHJ4DA4HADN3LRRom', 'qDcdpiWIDJPX6Ut1QGZA'];
  for (let attempt = 0; attempt < 60; attempt++) {
    const state = loadPrivateDraw({ missingKey: true });
    for (const id of ids) state.records.set(`users/${id}`, { name: id });
    state.records.set('editions/2026/draws/secret', { version: 2 });
    const order = [...ids.slice(attempt % ids.length), ...ids.slice(0, attempt % ids.length)];
    const recipients = new Set();
    for (let index = 0; index < order.length; index++) {
      const id = order[index];
      const target = await state.exports.getOrCreatePrivateDraw(id);
      assert.equal(draw.canPickSecret(id, target), true);
      assert.equal(recipients.has(target), false);
      recipients.add(target);
      assert.equal(state.writes(), index + 1);
      for (const waiting of order.slice(index + 1)) assert.equal(state.records.get(`users/${waiting}`).picked, undefined);
    }
    assert.equal(recipients.size, ids.length);
  }
});

test('a stale tab running the old all-at-once draw cannot overwrite anyone once the guard exists', async () => {
  const state = loadPrivateDraw({ missingKey: true });
  for (const id of ['alice', 'bob', 'third']) state.records.set(`users/${id}`, { name: id });
  assert.equal(await state.exports.getOrCreatePrivateDraw('alice') !== undefined, true);
  const snapshot = JSON.stringify([...state.records]);
  const writesBefore = state.writes();
  const legacy = loadPrivateDraw({ missingKey: true, source: 'tests/fixtures/legacy-secret-draw.ts.txt' });
  legacy.records.clear();
  for (const [path, value] of state.records) legacy.records.set(path, value);
  await assert.rejects(legacy.exports.getOrCreatePrivateDraw('bob'), /não faz parte/);
  assert.equal(await legacy.exports.getOrCreatePrivateDraw('alice'), state.records.get('users/alice').picked);
  assert.equal(legacy.writes(), 0);
  assert.equal(JSON.stringify([...legacy.records]), snapshot);
  assert.equal(state.writes(), writesBefore);
});
