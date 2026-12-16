import { useEffect, useState } from "react";
import {
  beginGuest, beginLocalGuest, currentScope, logoutEmptyFoundation,
  observeIdentity, refreshIdentity, restoreLocalScope
} from "./boundary";
import { ApiFailure } from "./api";
import { installGuidance } from "./pwa";
import { TaskWorkspace } from "./features/tasks/TaskWorkspace";
import { ShellNavigation } from "./components/ShellNavigation";
import questifySymbol from "./brand/questify-symbol.svg";
import "./App.css";

export function App() {
  const [status, setStatus] = useState("Conectando…");
  const [guest, setGuest] = useState(false);
  const [namespace, setNamespace] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const [ready, setReady] = useState(false);
  const [initialized, setInitialized] = useState(false);

  function snapshot() {
    const value = currentScope();
    setNamespace(value?.namespace ?? null);
    setGuest(value?.kind === "guest"); setLocal(value?.kind === "local");
    return value;
  }

  useEffect(() => {
    let live = true;
    const stop = observeIdentity(() => {
      if (!live) return;
      const value = snapshot();
      if (!value) { setReady(false); setStatus("Sessão alterada. Reconecte para continuar."); }
    });
    void (async () => {
      try {
        await restoreLocalScope();
      } catch {
        if (live) {
          setStatus("Armazenamento local indisponível. Não foi possível abrir suas tarefas.");
          setInitialized(true);
        }
        return;
      }
      if (!live) return;
      try {
        const value = await refreshIdentity();
        if (!live) return;
        const selected = snapshot();
        setReady(true);
        setStatus(selected?.kind === "local" ? "Modo local. Seus dados ainda não têm cópia no servidor."
          : value.user ? "Sessão conectada." : "Você pode continuar sem conta.");
      } catch (failure) {
        if (!live) return;
        if (!navigator.onLine && failure instanceof TypeError) {
          const selected = snapshot();
          setReady(Boolean(selected));
          setStatus(selected ? "Sem conexão. Seus dados locais foram preservados." : "Sem conexão. Nenhum dado local será apagado.");
        } else {
          setReady(false);
          setStatus(failure instanceof ApiFailure
            ? "Não foi possível validar sua sessão. Reconecte para continuar."
            : "Não foi possível abrir suas tarefas. Seus dados foram preservados.");
        }
      } finally { if (live) setInitialized(true); }
    })();
    return () => { live = false; stop(); };
  }, []);

  async function connect() {
    try {
      await beginGuest();
      snapshot(); setReady(true);
      setStatus("Modo convidado conectado.");
    } catch (failure) {
      setStatus(failure instanceof Error && failure.message === "local_guest_binding_requires_sync"
        ? "Seus dados locais foram preservados. Conectar este espaço depende da sincronização, ainda indisponível."
        : "Não foi possível conectar. Tente novamente.");
    }
  }

  async function continueLocal() {
    try {
      await beginLocalGuest(); snapshot(); setReady(true);
      setStatus("Modo local. Seus dados ainda não têm cópia no servidor.");
    } catch { setStatus("Armazenamento local indisponível. Não foi possível abrir suas tarefas."); }
  }

  async function leave() {
    try {
      await logoutEmptyFoundation();
      snapshot(); setReady(false);
      setStatus("Sessão encerrada.");
    } catch {
      setStatus("A saída foi interrompida. Preserve seus dados; sincronização, exportação ou descarte exigem confirmação.");
    }
  }

  const tasksAvailable = Boolean(ready && namespace);

  return (
    <div className="app-shell">
      <a className="skip" href="#conteudo">Pular para o conteúdo</a>
      <header className="app-header">
        <img src={questifySymbol} alt="" width="56" height="56" />
        <div><span className="wordmark">Questify</span><p>Cozy Guild</p></div>
      </header>
      <aside className="app-sidebar" aria-label="Navegação do Questify">
        <ShellNavigation tasksAvailable={tasksAvailable} />
        <p className="sidebar-tagline">Pequenas missões, dias mais leves.</p>
      </aside>
      <main id="conteudo" className="app-main">
        <div className="page-heading">
          <h1>{tasksAvailable ? "Nova tarefa" : "Um passo de cada vez."}</h1>
        </div>
        <section id="jornada" aria-labelledby="foundation-title"
          className={tasksAvailable ? "session-card session-card-compact" : "session-card"}>
          <div>
            <h2 id="foundation-title">{tasksAvailable ? "Sessão" : "Sua jornada está começando"}</h2>
            <p role="status" aria-live="polite">{status}</p>
          </div>
          <div className="session-actions">
            {initialized && (guest || local
              ? <>
                  <button onClick={() => { void leave(); }}>Sair</button>
                  {local && <button onClick={() => { void connect(); }}>Continuar como convidado</button>}
                </>
              : namespace === null && <>
                  <button onClick={() => { void connect(); }}>Continuar como convidado</button>
                  <button onClick={() => { void continueLocal(); }}>Continuar neste dispositivo</button>
                </>)}
          </div>
          {!namespace && <p>Companheiro, sono e progresso ainda não estão disponíveis.</p>}
        </section>
        {ready && namespace && <TaskWorkspace key={namespace} />}
        <div className="support-grid">
          <section aria-labelledby="install-title" className="support-card">
            <h2 id="install-title">Instalar é opcional</h2>
            <p>{installGuidance(navigator.userAgent, matchMedia("(display-mode: standalone)").matches)}</p>
            <p>Você pode continuar usando este site sem instalar ou ativar notificações.</p>
          </section>
          <section aria-labelledby="storage-title" className="support-card">
            <h2 id="storage-title">Sobre seus dados</h2>
            <p>O navegador pode remover dados guardados apenas neste dispositivo.</p>
            <p>Tarefas ficam neste dispositivo até a sincronização estar disponível. Nenhuma recompensa foi concedida.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
