import type { LocalTask } from "./attributes";
import type { TaskSyncReport } from "./task-sync";

const labels = {
  pending: { compact: "A sincronizar", full: "Aguardando sincronização" },
  synced: { compact: "Sincronizada", full: "Sincronizada" },
  conflict: { compact: "Conflito de sincronização", full: "Conflito de sincronização. Suas alterações foram preservadas." },
  rejected: { compact: "Alteração não enviada", full: "O servidor não aceitou a alteração. Seus dados foram preservados neste dispositivo." }
};

export function taskSyncLabel(status: LocalTask["sync_status"], compact = false) {
  return compact ? labels[status].compact : labels[status].full;
}

export function TaskSyncStatus({ status }: { status: LocalTask["sync_status"] }) {
  return <p className="task-sync-status" data-sync={status} role="status">{taskSyncLabel(status)}</p>;
}

export function TaskSyncNotice({ report, onRetry }: { report: TaskSyncReport | null; onRetry: () => void }) {
  if (!report || (!report.pending && !report.blocked && report.state !== "retrying" && report.state !== "unavailable")) return null;

  const retrying = report.state === "retrying" || report.state === "unavailable";
  let message = "";
  if (!report.online && report.pending) message = "Sem conexão. Há alterações aguardando sincronização.";
  else if (retrying) message = "Não foi possível sincronizar agora. Seus dados locais foram preservados.";
  else if (report.pending) message = report.state === "running" ? "Sincronizando alterações…" : "Há alterações aguardando sincronização.";

  return <section className="task-sync-notice" aria-label="Sincronização de tarefas">
    <div role="status">
      {message && <p>{message}</p>}
      {report.blocked && <p>Há alterações que precisam de revisão. Elas foram preservadas neste dispositivo.</p>}
    </div>
    {retrying && report.online && <button type="button" className="task-secondary" onClick={onRetry}>Tentar novamente</button>}
  </section>;
}
