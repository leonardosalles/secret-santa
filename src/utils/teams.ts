import { randomIndex } from "./draw";

export type TeamMember = { id: string; name: string };
export type GincanaTeam = { name: string; color: string; emblem: number; members: TeamMember[] };
export const TEAM_IDENTITIES = [
  { name: "Alfa", color: "#fb923c", emblem: 0 },
  { name: "Beta", color: "#c4b5fd", emblem: 1 },
  { name: "Gama", color: "#facc15", emblem: 2 },
  { name: "Delta", color: "#67e8f9", emblem: 3 },
  { name: "Épsilon", color: "#f9a8d4", emblem: 4 },
  { name: "Zeta", color: "#86efac", emblem: 5 },
  { name: "Eta", color: "#60a5fa", emblem: 6 },
  { name: "Teta", color: "#f87171", emblem: 7 },
];

export function getTeamIdentity(index: number) {
  const identity = TEAM_IDENTITIES[index % TEAM_IDENTITIES.length];
  const round = Math.floor(index / TEAM_IDENTITIES.length);
  return { ...identity, name: round ? `${identity.name} ${round + 1}` : identity.name };
}

// A lone leftover joins the last full team instead of playing alone.
export function getTeamSizes(total: number, playersPerTeam: number): number[] {
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(playersPerTeam) || playersPerTeam < 1) return [];
  const fullTeams = Math.floor(total / playersPerTeam);
  const remainder = total % playersPerTeam;
  const sizes = Array<number>(fullTeams).fill(playersPerTeam);
  if (remainder === 1 && fullTeams > 0) sizes[sizes.length - 1]++;
  else if (remainder > 0) sizes.push(remainder);
  return sizes;
}

// These companions apply only to the gincana team draw.
export const TEAM_COMPANION_RULES = [
  { participantId: "0pAgpLw2v0fX8jSAOa4S", companionIds: ["8XMSxkx4o76ovr8ZbXGt", "QinPsdEHNsXIVE8m8Piy"] },
  { participantId: "FJqwCjA3770jm14dXQKC", companionIds: ["4BLEK67LGLBqGHXZUafB", "JHhttKvVQ6adlEP0VYst"] },
  { participantId: "s94PdCMZ7iHdK1A4VTmt", companionIds: ["A6a8F2BPiWITLBDmOE11"] },
];

export function getTeamSelectionError(members: TeamMember[]): string {
  for (const rule of TEAM_COMPANION_RULES) {
    const participant = members.find(member => member.id === rule.participantId);
    if (participant && !members.some(member => rule.companionIds.includes(member.id))) {
      return `Selecione também um dos acompanhantes de ${participant.name} para formar as equipes.`;
    }
  }
  return "";
}

export function drawTeams(members: TeamMember[], playersPerTeam: number): GincanaTeam[] {
  if (!Number.isSafeInteger(playersPerTeam) || playersPerTeam < 1 || members.length < 1) {
    throw new Error("Selecione participantes e informe um número inteiro de jogadores por equipe maior que zero.");
  }
  if (new Set(members.map(({ id }) => id)).size !== members.length) throw new Error("Existem participantes repetidos.");
  const selectionError = getTeamSelectionError(members);
  if (selectionError) throw new Error(selectionError);
  function shuffle<T>(items: T[]) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  const sizes = getTeamSizes(members.length, playersPerTeam);
  const selectedIds = new Set(members.map(member => member.id));
  const groups: Set<string>[] = [];
  for (const rule of TEAM_COMPANION_RULES) {
    if (!selectedIds.has(rule.participantId)) continue;
    const group = new Set([rule.participantId, ...rule.companionIds.filter(id => selectedIds.has(id))]);
    // Merge overlapping rules so nobody can be duplicated or split across teams.
    for (let i = groups.length - 1; i >= 0; i--) {
      if ([...groups[i]].some(id => group.has(id))) {
        for (const id of groups[i]) group.add(id);
        groups.splice(i, 1);
      }
    }
    groups.push(group);
  }
  const companionGroups = shuffle(groups.map(group => [...group])).sort((a, b) => b.length - a.length);
  let result: TeamMember[][] | null = null;

  // Place entire companion groups before filling the remaining spots.
  function placeGroups() {
    const teams: TeamMember[][] = sizes.map(() => []);
    const pairedIds = new Set(companionGroups.flat());
    function place(index: number): boolean {
      if (index === companionGroups.length) {
        const singles = shuffle(members.filter(member => !pairedIds.has(member.id)));
        for (let i = 0; i < teams.length; i++) {
          while (teams[i].length < sizes[i]) teams[i].push(singles.pop()!);
          teams[i] = shuffle(teams[i]);
        }
        result = teams;
        return true;
      }
      const group = companionGroups[index].map(id => members.find(member => member.id === id)!);
      const tried = new Set<number>();
      for (const i of shuffle(sizes.map((_, i) => i))) {
        const space = sizes[i] - teams[i].length;
        if (space < group.length || tried.has(space)) continue;
        tried.add(space);
        teams[i].push(...group);
        if (place(index + 1)) return true;
        teams[i].splice(-group.length);
      }
      return false;
    }
    return place(0);
  }
  if (!placeGroups() || !result) {
    throw new Error("Não é possível manter os acompanhantes juntos com esse tamanho de equipe. Aumente o número de jogadores por equipe.");
  }
  return (result as TeamMember[][]).map((team, index) => ({
    ...getTeamIdentity(index),
    members: team.map(({ id, name }) => ({ id, name })),
  }));
}
