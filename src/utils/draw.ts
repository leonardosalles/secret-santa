// Use unbiased random indices for individual draws and shuffles.
export function randomIndex(length: number) {
  if (!Number.isInteger(length) || length < 1 || length > 2 ** 32) throw new Error("Lista de participantes inválida.");
  const value = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % length);
  do { crypto.getRandomValues(value); } while (value[0] >= limit);
  return value[0] % length;
}

// Directional restriction for the secret gift draw only.
export function canPickSecret(giverId: string, recipientId: string): boolean {
  return giverId !== recipientId && !(giverId === "ByICHJ4DA4HADN3LRRom" && recipientId === "qDcdpiWIDJPX6Ut1QGZA");
}

function assignmentState(ids: string[], fixed: Record<string, string>) {
  if (ids.length < 2 || new Set(ids).size !== ids.length) throw new Error("São necessários pelo menos dois participantes diferentes.");
  const assigned: Record<string, string> = Object.assign(Object.create(null), fixed);
  const used = new Set(Object.values(fixed));
  if (used.size !== Object.values(fixed).length || Object.entries(fixed).some(([id, target]) => !ids.includes(id) || !ids.includes(target) || !canPickSecret(id, target))) {
    throw new Error("Os resultados antigos têm conflitos. Nenhum resultado foi alterado.");
  }
  return { assigned, remaining: ids.filter(id => !assigned[id]), available: ids.filter(id => !used.has(id)) };
}

// Feasibility only: never chooses or reserves recipients for other participants.
function canComplete(remaining: string[], available: string[]): boolean {
  const matched = new Map<string, string>();
  function match(giver: string, visited: Set<string>): boolean {
    for (const recipient of available) {
      if (!canPickSecret(giver, recipient) || visited.has(recipient)) continue;
      visited.add(recipient);
      const previous = matched.get(recipient);
      if (!previous || match(previous, visited)) {
        matched.set(recipient, giver);
        return true;
      }
    }
    return false;
  }
  return remaining.every(giver => match(giver, new Set()));
}

export function pickParticipant(ids: string[], userId: string, fixed: Record<string, string> = {}): string {
  if (!ids.includes(userId)) throw new Error("Participante não encontrado.");
  const { assigned, remaining, available } = assignmentState(ids, fixed);
  if (assigned[userId]) return assigned[userId];
  const others = remaining.filter(id => id !== userId);
  const candidates = available.filter(target => canPickSecret(userId, target) && canComplete(others, available.filter(id => id !== target)));
  if (!candidates.length) throw new Error("Não é possível sortear respeitando as restrições e os resultados já salvos. Nenhum resultado foi alterado.");
  return candidates[randomIndex(candidates.length)];
}

export function assignParticipants(ids: string[], fixed: Record<string, string> = {}) {
  const { assigned, remaining, available: shuffled } = assignmentState(ids, fixed);
  if (!canComplete(remaining, shuffled)) {
    throw new Error("Não é possível completar o sorteio respeitando as restrições e os resultados antigos. Nenhum resultado foi alterado.");
  }
  // Rejection sampling gives every valid completion the same probability.
  do {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
  } while (remaining.some((id, i) => !canPickSecret(id, shuffled[i])));
  remaining.forEach((id, i) => { assigned[id] = shuffled[i]; });
  return assigned;
}
