import { useEffect, useState } from "react";
import { beginGuest, logoutEmptyFoundation, observeIdentity, refreshIdentity } from "./boundary";
import { installGuidance } from "./pwa";

export function App() {
  const [status, setStatus] = useState("Conectando…");
  const [guest, setGuest] = useState(false);

  useEffect(() => {
    let live = true;
    const stop = observeIdentity(() => {
      if (live) {
        setGuest(false);
        setStatus("Sessão alterada. Reconecte para continuar.");
      }
    });
    void refreshIdentity().then(value => {
      if (!live) return;
      setGuest(value.user?.kind === "guest");
      setStatus(value.user ? "Sessão conectada." : "Você pode continuar sem conta.");
    }).catch(() => {
      if (live) setStatus("Sem conexão. Nenhum dado local será apagado.");
    });
    return () => { live = false; stop(); };
  }, []);

  async function connect() {
    try {
      await beginGuest();
      setGuest(true);
      setStatus("Modo convidado conectado.");
    } catch {
      setStatus("Não foi possível conectar. Tente novamente.");
    }
  }

  async function leave() {
    try {
      await logoutEmptyFoundation();
      setGuest(false);
      setStatus("Sessão encerrada.");
    } catch {
      setStatus("A saída foi interrompida. Preserve seus dados; sincronização, exportação ou descarte exigem confirmação.");
    }
  }

  return (
    <>
      <a className="skip" href="#conteudo">Pular para o conteúdo</a>
      <header><span className="wordmark">Questify</span></header>
      <div className="layout">
        <aside aria-label="Sobre esta versão">
          <h2>Cozy Guild</h2>
          <p>Pequenas missões, dias mais leves.</p>
        </aside>
        <main id="conteudo">
          <h1>Um passo de cada vez.</h1>
          <section aria-labelledby="foundation-title">
            <h2 id="foundation-title">Sua jornada está começando</h2>
            <p>Esta versão apresenta a estrutura inicial do Questify.</p>
            <p>Tarefas, companheiro, sono e progresso ainda não estão disponíveis.</p>
            <p role="status" aria-live="polite">{status}</p>
            {guest
              ? <button onClick={() => { void leave(); }}>Sair</button>
              : <button onClick={() => { void connect(); }}>Continuar como convidado</button>}
          </section>
          <section aria-labelledby="install-title">
            <h2 id="install-title">Instalar é opcional</h2>
            <p>{installGuidance(navigator.userAgent, matchMedia("(display-mode: standalone)").matches)}</p>
            <p>Você pode continuar usando este site sem instalar ou ativar notificações.</p>
          </section>
          <section aria-labelledby="storage-title">
            <h2 id="storage-title">Sobre seus dados</h2>
            <p>O navegador pode remover dados guardados apenas neste dispositivo.</p>
            <p>Nenhuma tarefa ou recompensa é criada nesta versão inicial.</p>
          </section>
        </main>
      </div>
    </>
  );
}
