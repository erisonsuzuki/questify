import { useId, useLayoutEffect, useRef } from "react";
import type { CompletionResult } from "./TaskCompletion";
import { TaskIcon } from "./TaskIcon";
import celebratingPanda from "../../brand/task-celebrate.webp";

const needs = { food: "Comida", hygiene: "Higiene", sleep: "Sono", fun: "Diversão" };

export function TaskCompletionResult({ result, desktop = false, onClose, onNext }: {
  result: CompletionResult; desktop?: boolean; onClose: () => void; onNext?: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { outcome, reward } = result.response;
  const reopened = outcome === "reopened";

  useLayoutEffect(() => {
    dialog.current?.showModal();
    heading.current?.focus();
  }, []);

  return <dialog ref={dialog}
    className={`task-dialog task-completion-result${desktop ? " desktop-task-dialog" : ""}`}
    aria-labelledby={`${id}-title`} onClose={onClose}>
    {desktop && <button type="button" className="desktop-editor-close" aria-label="Fechar"
      onClick={() => dialog.current?.close()}><TaskIcon name="close" /></button>}
    {!reopened && <p className="task-status"><TaskIcon name="check" />Concluída</p>}
    {!reopened && <img src={celebratingPanda} width="160" height="160" alt="" />}
    <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>{reopened ? "Tarefa reaberta"
      : desktop ? "Missão cumprida!" : "Tarefa concluída!"}</h2>
    <p>{result.task.title}</p>
    {outcome === "granted" && reward && <>
      <ul className="task-earned-rewards" aria-label="Recompensa recebida">
        <li>+{reward.xp} XP</li>
        <li>+{reward.leaves} folhas</li>
        {reward.care && reward.care.points > 0 && <li>+{reward.care.points} {needs[reward.care.need]}</li>}
        {reward.items.map(item => <li key={item.id}>{item.quantity > 1 && `${item.quantity} × `}{item.name}</li>)}
      </ul>
      {reward.play_credit > 0 && <p>Você ganhou {reward.play_credit} crédito para brincar.</p>}
    </>}
    {outcome === "already_granted" && <p>Você já recebeu a recompensa desta tarefa.</p>}
    {reopened && reward && <p>A recompensa que você recebeu foi mantida.</p>}
    {!reopened && onNext && <button type="button" className="task-finish-button" onClick={onNext}>Ver próxima tarefa</button>}
    <button type="button" className={onNext && !reopened ? "task-secondary task-finish-button" : "task-finish-button"}
      onClick={() => dialog.current?.close()}>{reopened ? "Voltar à tarefa" : "Voltar à trilha"}</button>
  </dialog>;
}
