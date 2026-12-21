import { TaskIcon } from "../features/tasks/TaskIcon";
import type { DesktopTaskView } from "../features/tasks/task-navigation";
import "./ShellNavigation.css";

const entries = [
  { label: "Início", href: "#conteudo", icon: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z" },
  { label: "Tarefas", href: "#tasks-title", icon: "m5 12 4 4L19 6" },
  { label: "Companheiro", mobileLabel: "Panda", icon: "M8 8a4 4 0 1 1 8 0v2a6 6 0 1 1-8 0Z" },
  { label: "Progresso", icon: "M4 20 20 4M8 4h12v12" },
  { label: "Configurações", mobileLabel: "Perfil", profile: true, icon: "M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-8 0v6" }
];

export function DesktopNavigation({ tasksAvailable, view, onView, onRewards }: {
  tasksAvailable: boolean; view: DesktopTaskView | "rewards"; onView: (view: DesktopTaskView) => void;
  onRewards: () => void;
}) {
  return <nav aria-label="Navegação principal" className="desktop-shell-nav">
    <button type="button" disabled={!tasksAvailable} onClick={() => onView("trail")}
      aria-current={tasksAvailable && view === "trail" ? "page" : undefined}>
      <TaskIcon name="trail" />Trilha
    </button>
    <button type="button" disabled={!tasksAvailable} onClick={() => onView("list")}
      aria-current={tasksAvailable && view === "list" ? "page" : undefined}>
      <TaskIcon name="list" />Tarefas
    </button>
    <button type="button" disabled={!tasksAvailable} onClick={onRewards}
      aria-current={tasksAvailable && view === "rewards" ? "page" : undefined}>
      <TaskIcon name="trophy" />Recompensas
    </button>
  </nav>;
}

export function ShellNavigation({ tasksAvailable, onProfile, onTasks }: {
  tasksAvailable: boolean; onProfile: () => void; onTasks: () => void;
}) {
  return <nav aria-label="Navegação principal" className="shell-nav">
    {entries.map(entry => {
      const isTasks = entry.href === "#tasks-title";
      const active = tasksAvailable ? isTasks : entry.href === "#conteudo";
      const contents = <>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={entry.icon} /></svg>
        <span>{entry.mobileLabel ?? entry.label}</span>
      </>;

      if (entry.profile) {
        return <button key={entry.label} type="button" className="nav-item" aria-haspopup="dialog" onClick={onProfile}>{contents}</button>;
      }

      if (entry.href && (!isTasks || tasksAvailable)) {
        return <a key={entry.label} href={entry.href} className="nav-item"
          aria-current={active ? "location" : undefined} onClick={isTasks ? onTasks : undefined}>{contents}</a>;
      }

      return <button key={entry.label} type="button" disabled className="nav-item"
        aria-label={`${entry.label} — ${isTasks ? "continue como convidado para acessar" : "Em breve"}`}>
        {contents}<small>{isTasks ? "Começar" : "Em breve"}</small>
      </button>;
    })}
  </nav>;
}
