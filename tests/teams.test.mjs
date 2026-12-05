import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';
function load(path, require = () => {}) {
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 } });
  const exports = {};
  runInNewContext(outputText, { exports, require, crypto: webcrypto, Uint32Array });
  return exports;
}
const random = load('src/utils/draw.ts');
const { drawTeams } = load('src/utils/teams.ts', () => random);
test('equal teams include every selected player exactly once with unique identities', () => {
  for (let count = 2; count <= 8; count++) {
    for (let size = 1; size <= 10; size++) {
      const players = Array.from({ length: count * size }, (_, i) => ({ id: String(i), name: `Player ${i}`, secret: 'private' }));
      const before = JSON.stringify(players);
      const teams = drawTeams(players, size);
      assert.equal(teams.length, count);
      assert.deepEqual(Array.from(teams, team => team.name), ['Alfa', 'Beta', 'Gama', 'Delta', 'Épsilon', 'Zeta', 'Eta', 'Teta'].slice(0, count));
      assert.equal(new Set(teams.map(t => t.name)).size, count);
      assert.equal(new Set(teams.map(t => t.emblem)).size, count);
      const members = teams.flatMap(t => t.members);
      assert.equal(members.length, players.length);
      assert.equal(new Set(members.map(p => p.id)).size, players.length);
      for (const team of teams) assert.equal(team.members.length, size);
      for (const member of members) assert.deepEqual(Object.keys(member).sort(), ['id', 'name']);
      assert.equal(JSON.stringify(players), before);
    }
  }
});
test('a lone leftover joins a full team while larger remainders keep a smaller team', () => {
  for (const [total, expected] of [[1, [1]], [2, [2]], [5, [5]], [9, [4, 5]], [13, [4, 4, 5]], [15, [4, 4, 4, 3]], [17, [4, 4, 4, 5]], [18, [4, 4, 4, 4, 2]], [40, Array(10).fill(4)]]) {
    const players = Array.from({ length: total }, (_, i) => ({ id: String(i), name: String(i) }));
    const teams = drawTeams(players, 4);
    assert.deepEqual(Array.from(teams, team => team.members.length), expected);
    assert.equal(new Set(teams.flatMap(t => t.members.map(p => p.id))).size, total);
    assert.equal(new Set(teams.map(t => t.name)).size, teams.length);
  }
});
test('one team can contain fewer than the requested number and size one includes everyone', () => {
  const players = Array.from({ length: 3 }, (_, i) => ({ id: String(i), name: String(i) }));
  assert.equal(drawTeams(players, 10)[0].members.length, 3);
  assert.equal(drawTeams(players, 1).length, 3);
});
test('invalid sizes, empty selections and duplicate players are rejected', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({ id: String(i), name: String(i) }));
  for (const size of [0, -1, 2.5, NaN, Infinity]) assert.throws(() => drawTeams(players, size));
  assert.throws(() => drawTeams([], 2));
  assert.throws(() => drawTeams([players[0], players[0]], 2));
});

const familyRules = [
  ['0pAgpLw2v0fX8jSAOa4S', ['8XMSxkx4o76ovr8ZbXGt', 'QinPsdEHNsXIVE8m8Piy']],
  ['FJqwCjA3770jm14dXQKC', ['4BLEK67LGLBqGHXZUafB', 'JHhttKvVQ6adlEP0VYst']],
  ['s94PdCMZ7iHdK1A4VTmt', ['A6a8F2BPiWITLBDmOE11']],
];
const toMembers = ids => ids.map(id => ({ id, name: id }));
function assertFamilies(teams, rules = familyRules) {
  for (const [id, companions] of rules) {
    const team = teams.find(team => team.members.some(member => member.id === id));
    assert.ok(team);
    for (const companion of companions) assert.ok(team.members.some(member => member.id === companion));
  }
}
test('every repeated team draw keeps each child and the fixed pair with their companions', () => {
  const ids = [...familyRules.flatMap(([id, companions]) => [id, ...companions]), ...Array.from({ length: 9 }, (_, i) => `other-${i}`)];
  const before = JSON.stringify(ids);
  for (const size of [3, 4, 5, 20]) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const teams = drawTeams(toMembers(ids), size);
      assertFamilies(teams);
      const drawnIds = teams.flatMap(team => team.members.map(member => member.id));
      assert.deepEqual([...drawnIds].sort(), [...ids].sort());
      assert.equal(new Set(drawnIds).size, ids.length);
    }
  }
  assert.equal(JSON.stringify(ids), before);
});
test('either allowed parent works even if the other parent is not selected', () => {
  for (const [child, parents] of familyRules) {
    for (const parent of parents) {
      const teams = drawTeams(toMembers([child, parent, 'other-1', 'other-2', 'other-3']), 2);
      assertFamilies(teams, [[child, [parent]]]);
    }
  }
});
test('missing required companions and impossible team capacities fail without splitting pairs', () => {
  for (const [child] of familyRules) {
    assert.throws(() => drawTeams(toMembers([child, 'unrelated']), 2), /acompanhantes/);
  }
  const paired = toMembers(familyRules.flatMap(([child, parents]) => [child, parents[0]]));
  assert.throws(() => drawTeams(paired, 1), /tamanho de equipe/);
  assert.throws(() => drawTeams(paired, 3), /tamanho de equipe/);
  assertFamilies(drawTeams(paired, 2), familyRules.map(([child, parents]) => [child, [parents[0]]]));
});

test('all selected companions stay together and an undersized team cannot split them', () => {
  const [child, parents] = familyRules[0];
  const players = toMembers([child, ...parents, 'a', 'b', 'c']);
  for (let attempt = 0; attempt < 50; attempt++) {
    const teams = drawTeams(players, 3);
    assertFamilies(teams, [[child, parents]]);
    assert.equal(teams.length, 2);
    assert.ok(teams.every(team => team.members.length === 3));
  }
  assert.throws(() => drawTeams(players, 2), /tamanho de equipe/);
});
