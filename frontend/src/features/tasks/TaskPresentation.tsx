import type { ReactNode } from "react";
import curiousPanda from "../../brand/panda-curious.png";

export function TaskPresentation({ children }: { children: ReactNode }) {
  return <div className="task-composition">
    {children}
    <aside className="task-companion" aria-labelledby="companion-note">
      <h2 id="companion-note">Um passo de cada vez.</h2>
      <p>Você pode começar com uma tarefa pequena.</p>
      <p>Divida uma tarefa salva em passos menores.</p>
      <img src={curiousPanda} alt="Panda acompanhando a criação da tarefa" width="320" height="320" />
    </aside>
  </div>;
}
