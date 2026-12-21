import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { LocalTask } from "./attributes";
import { changeTaskLifecycle, editTask } from "./repository";
import { TaskEditor } from "./TaskEditor";
import { TaskIcon } from "./TaskIcon";

const labels = { edit: "Editar", archive: "Arquivar", restore: "Restaurar", delete: "Excluir" } as const;
type Action = keyof typeof labels;
type Request = { action: Action | "options"; snapshot: LocalTask; startWithSteps?: boolean };

export function TaskActions({ task, onRemoved, desktop, children }: {
  task: LocalTask; onRemoved: () => void; desktop?: { badge: ReactNode }; children?: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (request && modal) {
      if (!modal.open) modal.showModal();
      modal.querySelector<HTMLElement>("[data-modal-focus], [data-confirm-cancel], :not([hidden]) > [data-editor-focus]")?.focus();
    }
  }, [request]);

  function close() {
    dialog.current?.close();
  }

  function restoreFocus() {
    setRequest(null);
    if (opener.current?.isConnected) opener.current.focus();
  }

  async function confirm(action: Exclude<Action, "edit">, snapshot: LocalTask) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await changeTaskLifecycle(snapshot.id, snapshot.version, action);
      opener.current = null;
      close();
      onRemoved();
    } catch (failure) {
      setError(failure instanceof Error && failure.message === "stale_task_version"
        ? "A tarefa mudou em outra aba. Feche e tente novamente."
        : "Não foi possível salvar a alteração. Tente novamente.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const actions: Action[] = task.archived_at ? ["restore", "delete"] : ["edit", "archive", "delete"];
  function open(action: Request["action"], button: HTMLButtonElement, startWithSteps = false) {
    opener.current = button;
    setError("");
    setRequest({ action, snapshot: task, startWithSteps });
  }
  const options = request?.action === "options";
  const confirmation = request && request.action !== "edit" && request.action !== "options" ? request.action : null;
  return <>
    {desktop ? <div className="desktop-panel-header">
      {desktop.badge}
      <div className="desktop-panel-actions">
        {!task.archived_at && <button type="button" aria-haspopup="dialog" aria-label="Editar tarefa" title="Editar tarefa"
          onClick={event => open("edit", event.currentTarget)}><TaskIcon name="edit" /></button>}
        <button type="button" aria-haspopup="dialog" aria-label="Mais opções" title="Mais opções"
          onClick={event => open("options", event.currentTarget)}><TaskIcon name="more" /></button>
      </div>
    </div> : <div className="task-actions">
      {actions.map(action => <button key={action} type="button" className="task-secondary" aria-haspopup="dialog"
        onClick={event => open(action, event.currentTarget)}>{labels[action]} tarefa</button>)}
    </div>}
    {children}
    {desktop && !task.archived_at && task.status === "pending" && <button type="button" className="desktop-task-add-step" aria-haspopup="dialog"
      onClick={event => open("edit", event.currentTarget, true)}><TaskIcon name="plus" />Adicionar microtarefa</button>}
    <dialog ref={dialog} className={`task-dialog${desktop ? " desktop-task-dialog" : ""}`} aria-labelledby={`${id}-title`}
      aria-describedby={confirmation ? `${id}-description` : undefined}
      onCancel={event => { if (saving.current) event.preventDefault(); }} onClose={restoreFocus}>
      {request && <>
        <h4 id={`${id}-title`}>{request.action === "options" ? "Opções da tarefa" : `${labels[request.action]} tarefa${confirmation ? "?" : ""}`}</h4>
        {options && <>
          <button type="button" className="desktop-editor-close" aria-label="Fechar opções" onClick={close}><TaskIcon name="close" /></button>
          <div className="desktop-options-actions">
            {(task.archived_at ? ["restore", "delete"] as const : ["archive", "delete"] as const).map((action, index) =>
              <button key={action} type="button" className="task-secondary" data-action={action}
                data-modal-focus={index === 0 ? true : undefined} onClick={() => setRequest({ ...request, action })}>
                <TaskIcon name={action === "archive" ? "book" : action} />{labels[action]} tarefa
              </button>
            )}
          </div>
        </>}
        {request.action === "edit" ? <TaskEditor browserZone={task.time_zone} initial={request.snapshot}
          desktop={desktop ? { date: request.snapshot.trail_date ?? null, startWithSteps: request.startWithSteps } : undefined}
          persist={async (input, subtasks) => {
            saving.current = true;
            try {
              await editTask(request.snapshot.id, request.snapshot.version, input, desktop
                ? { revision: request.snapshot.subtasks_revision ?? 0, subtasks } : undefined);
            }
            finally { saving.current = false; }
          }} onCancel={close} onSaved={close} />
          : confirmation && <>
             <p id={`${id}-description`}>{{
               archive: "A tarefa ficará na lista de arquivadas:",
               restore: "A tarefa voltará para a lista de tarefas ativas:",
               delete: "A tarefa será removida deste dispositivo:"
             }[confirmation]} {request.snapshot.title}</p>
            {error && <p role="alert">{error}</p>}
            <div className="task-actions">
              <button type="button" data-confirm-cancel disabled={busy} onClick={close}>Cancelar</button>
               <button type="button" disabled={busy} onClick={() => { void confirm(confirmation, request.snapshot); }}>
                 {labels[confirmation]}
               </button>
            </div>
          </>}
      </>}
    </dialog>
  </>;
}
