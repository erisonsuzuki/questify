import { useLayoutEffect, useRef, useState } from "react";
import type { TaskSyncScope } from "../tasks/repository";
import { downloadGuestExport, guestExportFilename, guestSavePicker, readGuestExport, writeGuestExport } from "./guest-export";

const failedExport = "Não foi possível confirmar a exportação. Seus dados foram preservados.";

export function GuestHandoff({ scope, onClose }: { scope: TaskSyncScope; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const [download, setDownload] = useState<{ snapshot: string; contents: string; size: number } | null>(null);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  async function requireUnchanged(snapshot: string) {
    if (JSON.stringify(await readGuestExport(scope)) !== snapshot) throw new Error("guest_export_changed");
  }

  async function save() {
    setBusy(true);
    setFailed(false);
    setStatus("");
    setDownload(null);
    try {
      const picker = guestSavePicker();
      const handle = await picker?.({
        suggestedName: guestExportFilename,
        types: [{ description: "JSON", accept: { "application/json": [".json"] } }]
      });
      const data = await readGuestExport(scope);
      const snapshot = JSON.stringify(data);
      const contents = JSON.stringify({ ...data, exported_at: new Date().toISOString() }, null, 2);
      const file = new Blob([contents], { type: "application/json" });
      if (handle) {
        await writeGuestExport(handle, file);
        await requireUnchanged(snapshot);
        setStatus("Exportação confirmada.");
      } else {
        downloadGuestExport(file);
        setDownload({ snapshot, contents, size: file.size });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setStatus("Exportação cancelada. Seus dados foram preservados.");
      } else {
        setFailed(true);
      }
    } finally { setBusy(false); }
  }

  async function verify(file: File) {
    if (!download) return;
    setBusy(true);
    setFailed(false);
    setStatus("");
    try {
      if (file.size !== download.size || await file.text() !== download.contents) {
        throw new Error("guest_export_mismatch");
      }
      await requireUnchanged(download.snapshot);
      setStatus("Exportação confirmada.");
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="profile-dialog guest-handoff" aria-labelledby="guest-export-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="guest-export-title">Exportar dados de convidado</h2>
    <p>O arquivo contém os dados deste dispositivo. Ele pode não incluir alterações ainda não sincronizadas em outros dispositivos.</p>
    {download && <div className="guest-export-file">
      <label htmlFor="guest-export-file">Selecione o arquivo baixado</label>
      <input id="guest-export-file" type="file" accept=".json,application/json" disabled={busy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void verify(file);
      }} />
    </div>}
    {status && <p role="status">{status}</p>}
    {failed && <p role="alert">{failedExport}</p>}
    <div className="session-actions">
      <button type="button" className="profile-close" disabled={busy} onClick={onClose}>Fechar</button>
      <button type="button" disabled={busy} onClick={() => { void save(); }}>Baixar arquivo JSON</button>
    </div>
  </dialog>;
}
