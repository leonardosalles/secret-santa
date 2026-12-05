import { collection, getDocsFromServer, runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { APP_YEAR, IS_TEST_MODE } from "./app-config";
import { type EncryptedPicked } from "@/utils/crypto";
import { pickParticipant } from "@/utils/draw";

export async function getOrCreatePrivateDraw(userId: string): Promise<string | EncryptedPicked> {
  if (IS_TEST_MODE) throw new Error("O modo teste não grava sorteios.");
  const roster = await getDocsFromServer(collection(db, "users"));
  return runTransaction(db, async (transaction) => {
    // Reading every result makes simultaneous clicks conflict and retry safely:
    // two users cannot commit the same recipient.
    const snapshots = await Promise.all(roster.docs.map(user => transaction.get(user.ref)));
    const me = snapshots.find(user => user.id === userId);
    if (!me?.exists()) throw new Error("Participante não encontrado.");
    const existing = me.data()?.picked as string | EncryptedPicked | undefined;
    if (typeof existing === "string" && existing) return existing;
    if (existing && typeof existing === "object" && existing.year === APP_YEAR) return existing;
    const fixed: Record<string, string> = Object.create(null);
    for (const user of snapshots) {
      if (!user.exists()) throw new Error("A lista de participantes mudou. Atualize a página e tente novamente.");
      const picked = user.data()?.picked;
      if (typeof picked === "string" && picked) fixed[user.id] = picked;
      if (picked && typeof picked === "object" && picked.year === APP_YEAR) {
        throw new Error("Há resultados antigos cifrados que impedem verificar os nomes disponíveis. Nenhum resultado foi alterado.");
      }
    }
    const picked = pickParticipant(snapshots.map(user => user.id), userId, fixed);
    // Only the person who clicked gets a result. No edition-wide draw or writes.
    transaction.update(me.ref, { picked });
    return picked;
  });
}
