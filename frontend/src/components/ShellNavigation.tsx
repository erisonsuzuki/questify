import "./ShellNavigation.css";

const entries = [
  { label: "Início", href: "#jornada", icon: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z", mobile: true },
  { label: "Tarefas", href: "#tasks-title", icon: "m5 12 4 4L19 6", mobile: true },
  { label: "Companheiro", mobileLabel: "Panda", icon: "M8 8a4 4 0 1 1 8 0v2a6 6 0 1 1-8 0Z", mobile: true },
  { label: "Sono", icon: "M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z", mobile: false },
  { label: "Recompensas", icon: "M3 8h18v13H3Zm9 0v13M2 4h20v4H2Z", mobile: false },
  { label: "Progresso", icon: "M4 20 20 4M8 4h12v12", mobile: true },
  { label: "Configurações", mobileLabel: "Perfil", icon: "M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-8 0v6", mobile: true }
];

export function ShellNavigation({ tasksAvailable }: { tasksAvailable: boolean }) {
  return <nav aria-label="Navegação principal" className="shell-nav">
    {entries.map(entry => {
      const isTasks = entry.href === "#tasks-title";
      const active = tasksAvailable ? isTasks : entry.href === "#jornada";
      const className = `nav-item${entry.mobile ? "" : " nav-desktop-only"}`;
      const contents = <>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={entry.icon} /></svg>
        <span className="nav-wide-label">{entry.label}</span>
        <span className="nav-mobile-label">{entry.mobileLabel ?? entry.label}</span>
      </>;

      if (entry.href && (!isTasks || tasksAvailable)) {
        return <a key={entry.label} href={entry.href} className={className}
          aria-current={active ? "location" : undefined}>{contents}</a>;
      }

      return <button key={entry.label} type="button" disabled className={className}
        aria-label={`${entry.label} — ${isTasks ? "continue como convidado para acessar" : "Em breve"}`}>
        {contents}<small>{isTasks ? "Começar" : "Em breve"}</small>
      </button>;
    })}
  </nav>;
}
