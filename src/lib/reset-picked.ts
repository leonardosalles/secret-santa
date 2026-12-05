import { collection, deleteField, doc, getDocsFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { APP_YEAR, IS_TEST_MODE, runFirebaseWrite } from "./app-config";

export const DRAW_ADMIN_ID = "4BLEK67LGLBqGHXZUafB";

export async function resetPicked(userId: string | null): Promise<number> {
  if (userId !== DRAW_ADMIN_ID) throw new Error("Esta ação está disponível apenas para o organizador.");
  if (IS_TEST_MODE) return 0;
  const users = await getDocsFromServer(collection(db, "users"));
  if (users.size > 490) throw new Error("Há participantes demais para limpar em uma única operação.");
  const editionRef = doc(db, "editions", APP_YEAR, "draws", "secret");
  await runFirebaseWrite(() => runTransaction(db, async transaction => {
    const snapshots = await Promise.all(users.docs.map(user => transaction.get(user.ref)));
    for (const user of snapshots) {
      if (user.exists()) transaction.update(user.ref, { picked: deleteField() });
    }
    transaction.set(editionRef, { year: APP_YEAR, version: 3, mode: "individual", updatedAt: serverTimestamp() });
  }));
  return users.size;
}
