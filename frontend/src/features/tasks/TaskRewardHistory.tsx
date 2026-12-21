import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../../api";
import { acceptGeneration, currentScope, identityGeneration } from "../../boundary";
import type { TaskRewardReceipt } from "./attributes";
import { RewardAmounts } from "./RewardAmounts";
import "./task-reward-history.css";

type RewardHistory = { rewards: TaskRewardReceipt[]; total_xp: number; level: number };
type HistoryState = { status: "loading" | "failed" | "local" } | { status: "ready"; history: RewardHistory };
const awardedDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const number = new Intl.NumberFormat("pt-BR");

export function TaskRewardHistory({ onBack }: { onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<HistoryState>({ status: "loading" });

  useLayoutEffect(() => { heading.current?.focus(); }, []);

  useEffect(() => {
    const scope = currentScope();
    if (!scope?.user_id) {
      setState({ status: "local" });
      return;
    }
    let mounted = true;
    const generation = identityGeneration();
    const isCurrent = () => mounted && acceptGeneration(generation) && currentScope()?.namespace === scope.namespace;

    void api<RewardHistory>("/v1/tasks/rewards").then(history => {
      if (isCurrent()) setState({ status: "ready", history });
    }).catch(() => {
      if (isCurrent()) setState({ status: "failed" });
    });
    return () => { mounted = false; };
  }, [attempt]);

  return <section className="task-reward-history" aria-labelledby="reward-page-title">
    <div className="reward-page-heading">
      <h1 id="reward-page-title" ref={heading} tabIndex={-1}>Recompensas</h1>
      <button type="button" className="task-secondary" onClick={onBack}>Voltar às tarefas</button>
    </div>
    <section className="reward-history-card" aria-labelledby="reward-history-title" aria-busy={state.status === "loading"}>
      <h2 id="reward-history-title">Histórico de recompensas</h2>
      {state.status === "loading" && <p role="status">Carregando recompensas…</p>}
      {state.status === "local" && <p>Este espaço ainda não tem recompensas confirmadas no servidor.</p>}
      {state.status === "failed" && <>
        <p role="alert">Não foi possível carregar o histórico de recompensas.</p>
        <button type="button" onClick={() => {
          setState({ status: "loading" });
          setAttempt(value => value + 1);
        }}>Tentar novamente</button>
      </>}
      {state.status === "ready" && (state.history.rewards.length === 0
        ? <p>Nenhuma recompensa recebida ainda.</p>
        : <>
          <p className="reward-history-summary">
            <span>Nível {number.format(state.history.level)}</span>
            <span>{number.format(state.history.total_xp)} XP acumulados</span>
          </p>
          <ol className="reward-history-list" role="list" aria-label="Recompensas recebidas">
            {state.history.rewards.map(reward => <li key={reward.task_id}>
              <div className="reward-history-receipt-heading">
                <h3>{reward.task_title}</h3>
                <time dateTime={reward.awarded_at}>{awardedDate.format(new Date(reward.awarded_at))}</time>
              </div>
              <p className="task-reward-amounts"><RewardAmounts reward={reward} /></p>
            </li>)}
          </ol>
        </>)}
    </section>
  </section>;
}
