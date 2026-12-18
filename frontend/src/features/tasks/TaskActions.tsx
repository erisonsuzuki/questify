import { useId, useLayoutEffect, useRef, useState } from "react";
import type { LocalTask } from "./attributes";
import { changeTaskLifecycle, editTask } from "./repository";
import { TaskEditor } from "./TaskEditor";

const labels = { edit: "Editar", archive: "Arquivar", delete: "Excluir" } as const;
type Action = keyof typeof labels;

export function TaskActions({ task }: { task: LocalTask }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const [request, setRequest] = useState<{ action: Action; snapshot: LocalTask } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    if (request) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLElement>("[data-confirm-cancel], input")?.focus();
    }
  }, [request]);

  function close() {
    dialog.current?.close();
  }

  function restoreFocus() {
    setRequest(null);
    if (opener.current?.isConnected) opener.current.focus();
    else document.getElementById("saved-tasks-heading")?.focus();
  }

  async function confirm(action: "archive" | "delete", snapshot: LocalTask) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await changeTaskLifecycle(snapshot.id, snapshot.version, action);
      opener.current = null;
      close();
      document.getElementById("saved-tasks-heading")?.focus();
    } catch (failure) {
      setError(failure instanceof Error && failure.message === "stale_task_version"
        ? "A tarefa mudou em outra aba. Feche e tente novamente."
        : "Não foi possível salvar a alteração. Tente novamente.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const actions: Action[] = task.archived_at ? ["delete"] : ["edit", "archive", "delete"];
  return <>
    <div className="task-actions">
      {actions.map(action => <button key={action} type="button" aria-haspopup="dialog"
        onClick={event => {
          opener.current = event.currentTarget;
          setError("");
          setRequest({ action, snapshot: task });
        }}>{labels[action]} tarefa</button>)}
    </div>
    <dialog ref={dialog} className="task-dialog" aria-labelledby={`${id}-title`}
      aria-describedby={request?.action === "edit" ? undefined : `${id}-description`}
      onCancel={event => { if (saving.current) event.preventDefault(); }} onClose={restoreFocus}>
      {request && <>
        <h4 id={`${id}-title`}>{labels[request.action]} tarefa{request.action !== "edit" && "?"}</h4>
        {request.action === "edit" ? <TaskEditor browserZone={task.time_zone} initial={request.snapshot}
          persist={async input => {
            saving.current = true;
            try { await editTask(request.snapshot.id, request.snapshot.version, input); }
            finally { saving.current = false; }
          }} onCancel={close} onSaved={close} />
          : <>
            <p id={`${id}-description`}>{request.action === "archive"
              ? "A tarefa ficará na lista de arquivadas:" : "A tarefa será removida deste dispositivo:"} {request.snapshot.title}</p>
            {error && <p role="alert">{error}</p>}
            <div className="task-actions">
              <button type="button" data-confirm-cancel disabled={busy} onClick={close}>Cancelar</button>
              <button type="button" disabled={busy} onClick={() => {
                const { action, snapshot } = request;
                if (action !== "edit") void confirm(action, snapshot);
              }}>{labels[request.action]}</button>
            </div>
          </>}
      </>}
    </dialog>
  </>;
}
