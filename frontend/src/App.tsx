import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  beginGuest, beginLocalGuest, currentScope, identityGeneration, logoutEmptyFoundation,
  observeIdentity, refreshIdentity, restoreLocalScope
} from "./boundary";
import { ApiFailure } from "./api";
import { GuestHandoff } from "./features/identity/GuestHandoff";
import type { TaskSyncScope } from "./features/tasks/repository";
import { TaskWorkspace } from "./features/tasks/TaskWorkspace";
import { TaskIcon } from "./features/tasks/TaskIcon";
import { TaskRewardHistory } from "./features/tasks/TaskRewardHistory";
import { startTaskSync, type TaskSyncReport } from "./features/tasks/task-sync";
import { DesktopNavigation, ShellNavigation } from "./components/ShellNavigation";
import type { DesktopTaskView } from "./features/tasks/task-navigation";
import questifySymbol from "./brand/questify-symbol.svg";
import pandaAvatar from "./brand/panda-curious.png";
import "./App.css";

const offlineRetainedStatus = "Sem conexão. Seus dados locais foram preservados.";

export function App() {
  const [status, setStatus] = useState("Conectando…");
  const [guest, setGuest] = useState(false);
  const [namespace, setNamespace] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const [ready, setReady] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [desktopView, setDesktopView] = useState<DesktopTaskView>("trail");
  const [showingRewards, setShowingRewards] = useState(false);
  const [taskSync, setTaskSync] = useState<TaskSyncReport | null>(null);
  const [guestExport, setGuestExport] = useState<TaskSyncScope | null>(null);
  const retryTaskSync = useRef<(() => void) | null>(null);
  const rewardOpener = useRef<HTMLElement>(null);
  const profile = useRef<HTMLDialogElement>(null);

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
      setGuestExport(previous => previous?.namespace === value?.namespace &&
        previous?.generation === identityGeneration() ? previous : null);
      if (!value) {
        rewardOpener.current = null;
        setShowingRewards(false);
        setReady(false);
        setStatus("Sessão alterada. Reconecte para continuar.");
      }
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
          : value.user ? "" : "Você pode continuar sem conta.");
      } catch (failure) {
        if (!live) return;
        if (!navigator.onLine && failure instanceof TypeError) {
          const selected = snapshot();
          setReady(Boolean(selected));
          setStatus(selected ? offlineRetainedStatus : "Sem conexão. Nenhum dado local será apagado.");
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

  useEffect(() => {
    if (!ready || !namespace || !currentScope()?.user_id) {
      setTaskSync(null);
      return;
    }
    const sync = startTaskSync(namespace, report => {
      setTaskSync(report);
      if (report.online && report.contactedServer) {
        setStatus(previous => previous === offlineRetainedStatus ? "" : previous);
      }
    });
    retryTaskSync.current = sync.retry;
    return () => {
      retryTaskSync.current = null;
      sync.stop();
    };
  }, [ready, namespace]);

  useLayoutEffect(() => {
    if (showingRewards || !rewardOpener.current) return;
    const opener = rewardOpener.current;
    rewardOpener.current = null;
    const target = opener.getClientRects().length ? opener : document.getElementById("tasks-title");
    target?.focus();
  }, [showingRewards]);

  function openRewards() {
    if (showingRewards) return;
    rewardOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setShowingRewards(true);
  }

  function openTaskView(view?: DesktopTaskView) {
    if (view) setDesktopView(view);
    rewardOpener.current = null;
    setShowingRewards(false);
  }

  async function connect() {
    try {
      await beginGuest();
      snapshot(); setReady(true);
      setStatus("");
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
  const canLeave = initialized && (guest || local);
  function openProfile() {
    profile.current?.showModal();
  }

  return (
    <div className="app-shell">
      <a className="skip" href="#conteudo">Pular para o conteúdo</a>
      <header className="app-header">
        <div className="app-header-inner">
          <div className="app-brand">
            <img src={questifySymbol} alt="" width="56" height="56" />
            <div><span className="wordmark">Questify</span><p>Cozy Guild</p></div>
          </div>
          <DesktopNavigation tasksAvailable={tasksAvailable} view={showingRewards ? "rewards" : desktopView}
            onView={openTaskView} onRewards={openRewards} />
          <button type="button" className="app-avatar" aria-label="Sua sessão" aria-haspopup="dialog" onClick={openProfile}>
            <img src={pandaAvatar} alt="" width="40" height="40" />
          </button>
        </div>
      </header>
      <ShellNavigation tasksAvailable={tasksAvailable} onProfile={openProfile} onTasks={() => openTaskView()} />
      <dialog ref={profile} className="profile-dialog session-dialog" aria-labelledby="profile-title">
        <div className="session-dialog-header">
          <div>
            <h2 id="profile-title">Sua sessão</h2>
            {canLeave && <p>{local ? "Modo local" : "Modo convidado"}</p>}
          </div>
          <button type="button" className="profile-close session-dialog-close" aria-label="Fechar"
            onClick={() => profile.current?.close()}><TaskIcon name="close" /></button>
        </div>
        {canLeave ? <>
          <div className="session-dialog-export">
            <p id="profile-export-description">Baixe uma cópia das suas tarefas e alterações salvas neste dispositivo.</p>
            <button type="button" aria-haspopup="dialog" aria-describedby="profile-export-description" onClick={() => {
              if (namespace) setGuestExport({ namespace, generation: identityGeneration() });
            }}>Exportar dados de convidado</button>
          </div>
          <footer className="session-dialog-footer">
            <button type="button" className="profile-close" onClick={() => {
              profile.current?.close();
              void leave();
            }}>Sair</button>
          </footer>
        </> : <p>Nenhuma sessão disponível para encerrar.</p>}
      </dialog>
      {guestExport && <GuestHandoff scope={guestExport} onClose={() => setGuestExport(null)} />}
      <main id="conteudo" className="app-main">
        {!tasksAvailable && <div className="page-heading"><h1>Um passo de cada vez.</h1></div>}
        {(!tasksAvailable || status) && <section id="jornada" aria-labelledby="foundation-title"
          className={tasksAvailable ? "session-card session-card-compact" : "session-card"}>
          <div>
            <h2 id="foundation-title">{tasksAvailable ? "Sessão" : "Sua jornada está começando"}</h2>
            <p role="status" aria-live="polite">{status}</p>
          </div>
          <div className="session-actions">
            {initialized && (canLeave
              ? local && <button onClick={() => { void connect(); }}>Continuar como convidado</button>
              : namespace === null && <>
                  <button onClick={() => { void connect(); }}>Continuar como convidado</button>
                  <button onClick={() => { void continueLocal(); }}>Continuar neste dispositivo</button>
                </>)}
          </div>
          {!namespace && <p>Companheiro, sono e progresso ainda não estão disponíveis.</p>}
        </section>}
        {ready && namespace && <>
          <div hidden={showingRewards}>
            <TaskWorkspace key={namespace} desktopView={desktopView} onDesktopView={setDesktopView} onRewards={openRewards}
              syncReport={taskSync?.namespace === namespace ? taskSync : null} onRetrySync={() => retryTaskSync.current?.()} />
          </div>
          {showingRewards && <TaskRewardHistory key={namespace} onBack={() => setShowingRewards(false)} />}
        </>}
      </main>
    </div>
  );
}
