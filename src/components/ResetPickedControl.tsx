"use client";

import { useRef, useState } from "react";
import { LoaderCircle, RotateCcw } from "lucide-react";
import { DRAW_ADMIN_ID, resetPicked } from "@/lib/reset-picked";
import { IS_TEST_MODE } from "@/lib/app-config";
import styles from "./ResetPickedControl.module.css";

type Props = { userId: string | null; onReset: () => void };
export default function ResetPickedControl({ userId, onReset }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  if (userId !== DRAW_ADMIN_ID) return null;

  const reset = async () => {
    if (busy.current || !confirming) return;
    const activeId = document.cookie.split("; ").find(row => row.startsWith("amigo_secreto_user="))?.split("=")[1];
    if (activeId !== DRAW_ADMIN_ID) { setError("Entre novamente na conta do organizador."); return; }
    busy.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const count = await resetPicked(userId);
      onReset();
      setConfirming(false);
      setMessage(IS_TEST_MODE ? "Modo teste: somente a prévia local foi limpa. O Firebase não foi alterado." : `Resultados de ${count} participantes limpos. Cada pessoa já pode clicar para sortear.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível limpar os resultados. Tente novamente.");
    } finally { busy.current = false; setSaving(false); }
  };
  return <section className={styles.card} aria-label="Controles do organizador">
    <div className={styles.heading}><div><span>ORGANIZADOR</span><h3>Reiniciar o amigo secreto</h3><p>Apaga o picked de todos para cada pessoa sortear novamente pelo próprio acesso.</p></div>
      {!confirming && <button className={styles.reset} onClick={() => { setConfirming(true); setError(""); setMessage(""); }}><RotateCcw size={16} />Limpar pickeds</button>}
    </div>
    {confirming && <div className={styles.confirm}><p>Apagar os resultados de todos? Os nomes já revelados também serão apagados. Nenhum novo sorteio será executado.</p><div className={styles.actions}><button disabled={saving} onClick={() => setConfirming(false)}>Cancelar</button><button disabled={saving} className={styles.reset} onClick={reset}>{saving && <LoaderCircle size={16} className={styles.spinner} />}{saving ? "Limpando..." : "Sim, limpar todos"}</button></div></div>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {message && <p role="status" className={styles.message}>{message}</p>}
  </section>;
}
