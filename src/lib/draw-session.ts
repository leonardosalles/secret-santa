"use client";

import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase";
import { drawSessionKey, unlockDrawIdentity, type DrawIdentity } from "@/utils/crypto";

// Only old encrypted results need a password-unlocked key. New logins never
// generate identities or write key material to Firebase.
export async function prepareDrawSession(userId: string, password: string) {
  const snapshot = await getDoc(doc(db, "users", userId));
  const picked = snapshot.data()?.picked;
  if (!picked || typeof picked === "string") return;
  const identity = snapshot.data()?.drawIdentity as DrawIdentity | undefined;
  if (!identity) throw new Error("A chave do seu resultado antigo não está disponível. Nenhum resultado foi alterado.");
  const sessionKey = await unlockDrawIdentity(password, userId, identity.privateKey);
  sessionStorage.setItem(drawSessionKey(userId), sessionKey);
}
