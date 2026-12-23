import rewardRules from "../../../../config/task_reward_rules.json";

export type Category = "casa" | "autocuidado" | "rotina" | "estudo" |
  "trabalho" | "exercicio" | "projetos" | "other";
export type Priority = "baixa" | "media" | "alta";

export interface TaskAttributes {
  title: string;
  description: string;
  category: Category;
  due_at: string | null;
  trail_date?: string | null;
  time_zone: string;
  estimate_minutes: number | null;
  priority: Priority | null;
}

export interface LocalTask extends TaskAttributes {
  id: string;
  namespace: string;
  status: "pending" | "completed";
  archived_at?: string | null;
  version: number;
  created_at: string;
  sync_status: "pending" | "synced" | "conflict" | "rejected";
  subtasks?: Subtask[];
  subtasks_revision?: number;
  pending_completion_id?: string;
  delivered?: { version: number; subtasks_revision: number };
  reward?: TaskRewardReceipt;
  settled_completion?: { event_id: string; result: TaskCommandResponse };
}

export interface TaskRewardReceipt {
  task_id: string;
  task_title: string;
  category: Category;
  awarded_at: string;
  xp: number;
  leaves: number;
  play_credit: number;
  care: { need: "food" | "hygiene" | "sleep" | "fun"; points: number } | null;
  items: { id: string; name: string; quantity: number }[];
}

export interface Subtask {
  id: string;
  title: string;
  estimate_minutes: number | null;
  completed: boolean;
}

interface IntentionEnvelope {
  schema_version: 1;
  event_id: string;
  namespace: string;
  user_id: string | null;
  entity_id: string;
  occurred_at: string;
  state: "pending" | "conflict" | "rejected";
  failure_code?: string;
  task_version?: number;
}

export type TaskIntention = IntentionEnvelope & (
  | { type: "task.create"; expected_version: 0; payload: TaskAttributes }
  | { type: "task.edit"; expected_version: number; payload: TaskAttributes }
  | { type: "task.archive" | "task.restore" | "task.delete"; expected_version: number; payload: Record<string, never> }
  | { type: "task.subtasks.replace"; expected_version: number; payload: { subtasks: Subtask[] } }
  | { type: "task.complete"; expected_version: number; payload: { checklist_revision: number; allow_open_steps: boolean } }
  | { type: "task.reopen"; expected_version: number; payload: { checklist_revision: number } }
);

export type ServerTask = TaskAttributes & Pick<LocalTask, "id" | "status" | "archived_at" | "version" | "created_at" | "subtasks"> & {
  subtasks_revision: number;
  reward?: TaskRewardReceipt | null;
};

export type TaskCommandResponse = {
  task: ServerTask | null;
  outcome?: "granted" | "already_granted" | "reopened";
  reward?: TaskRewardReceipt | null;
};

export type TaskSyncResult =
  | { event_id: string; outcome: "applied" | "already_applied"; result: TaskCommandResponse }
  | { event_id: string; outcome: "conflict" | "rejected" | "retry" | "blocked"; code: string; retry_after_seconds?: number };

export function wallAt(instant: number, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(instant);
  const get = (type: string) => parts.find(part => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function deadlineCandidates(wall: string, zone: string): string[] {
  try { new Intl.DateTimeFormat("pt-BR", { timeZone: zone }).format(0); }
  catch { throw new TaskInputError("time_zone", "Informe um fuso horário válido."); }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall)) {
    throw new TaskInputError("due_at", "Confira a data e o horário.");
  }
  const nominal = Date.parse(`${wall}:00Z`);
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 16) !== wall) {
    throw new TaskInputError("due_at", "Confira a data e o horário.");
  }
  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = nominal + hours * 3_600_000;
    offsets.add(Date.parse(`${wallAt(sample, zone)}:00Z`) - sample);
  }
  return [...new Set([...offsets].map(offset => nominal - offset)
    .filter(value => wallAt(value, zone) === wall)
    .map(value => new Date(value).toISOString()))].sort();
}

export function deadlineUtc(wall: string, zone: string, occurrence = ""): string | null {
  if (!wall) return null;
  const choices = deadlineCandidates(wall, zone);
  if (!choices.length) throw new TaskInputError("due_at", "Este horário não existe nesse fuso. Escolha outro horário.");
  if (choices.length > 1 && !choices.includes(occurrence)) {
    throw new TaskInputError("due_at", "Este horário ocorre duas vezes. Escolha uma ocorrência.");
  }
  return choices.length === 1 ? choices[0] : occurrence;
}

export function deadlineLabel(utc: string | null, zone: string): string {
  return utc === null ? "Sem prazo" : new Intl.DateTimeFormat("pt-BR", {
    timeZone: zone, dateStyle: "short", timeStyle: "short"
  }).format(new Date(utc));
}

export const categories: Record<Category, string> = {
  casa: "Casa", autocuidado: "Autocuidado", rotina: "Rotina noturna",
  estudo: "Estudo", trabalho: "Trabalho", exercicio: "Exercício",
  projetos: "Projetos", other: "Outros"
};

export class TaskInputError extends Error {
  constructor(public readonly field: keyof TaskAttributes, message: string) {
    super(message);
  }
}

export const codePoints = (value: string): number => Array.from(value).length;

export function isTrailDate(value: string): boolean {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const midnight = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === value;
}

export function validateTitle(value: string): string {
  const title = value.trim();
  if (!title || codePoints(title) > 120) {
    throw new TaskInputError("title", "Informe um título de 1 a 120 caracteres.");
  }
  return title;
}

export function validateEstimate(value: number | null): void {
  if (value !== null && (!Number.isInteger(value) || value < 1 || value > 2_147_483_647)) {
    throw new TaskInputError("estimate_minutes", "Informe uma estimativa inteira e positiva em minutos.");
  }
}

export function validateTask(value: TaskAttributes): TaskAttributes {
  const title = validateTitle(value.title);
  if (codePoints(value.description) > 10_000) {
    throw new TaskInputError("description", "Use até 10.000 caracteres na descrição.");
  }
  if (!Object.hasOwn(categories, value.category)) throw new TaskInputError("category", "Escolha uma categoria válida.");
  try { new Intl.DateTimeFormat("pt-BR", { timeZone: value.time_zone }).format(0); }
  catch { throw new TaskInputError("time_zone", "Informe um fuso horário válido."); }
  if (value.due_at !== null && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.due_at) ||
      !Number.isFinite(Date.parse(value.due_at)) || new Date(value.due_at).toISOString() !== value.due_at)) {
    throw new TaskInputError("due_at", "Confira a data e o horário.");
  }
  validateEstimate(value.estimate_minutes);
  if (value.trail_date != null && !isTrailDate(value.trail_date)) {
    throw new TaskInputError("trail_date", "Confira o dia da trilha.");
  }
  if (value.priority !== null && !["baixa", "media", "alta"].includes(value.priority)) {
    throw new TaskInputError("priority", "Escolha uma prioridade válida.");
  }
  return { title, description: value.description, category: value.category, due_at: value.due_at,
    ...(value.trail_date !== undefined && { trail_date: value.trail_date }),
    time_zone: value.time_zone, estimate_minutes: value.estimate_minutes, priority: value.priority };
}

export function rewardPreview(category: Category): string {
  const rule = rewardRules.categories[category];
  const items: Record<string, { name: string }> = rewardRules.items;
  const extras = "items" in rule ? rule.items.map(id => items[id].name) : [];
  if ("care" in rule) {
    const label = category === "exercicio" ? "energia" : careLabels[rule.care.need].toLocaleLowerCase("pt-BR");
    extras.unshift(`${label} (+${rule.care.points})`);
  }
  const { xp, leaves } = rewardRules.base;
  return `Prévia provisória: ${xp} XP + ${leaves} folhas; ${extras.join(" · ") || "sem prêmio adicional"}. Nenhum prêmio foi concedido.`;
}

const careLabels: Readonly<Record<string, string>> = { food: "Comida", hygiene: "Higiene", sleep: "Sono", fun: "Diversão" };

export function rewardAmounts(reward: TaskRewardReceipt) {
  const amounts: { icon: "star" | "leaf" | "heart" | "gift" | "play"; label: string }[] = [
    { icon: "star", label: `+${reward.xp} XP` },
    { icon: "leaf", label: `+${reward.leaves} folhas` }
  ];
  if (reward.care && reward.care.points > 0) {
    const label = reward.category === "exercicio" ? "Energia" : careLabels[reward.care.need];
    amounts.push({ icon: "heart", label: `+${reward.care.points} ${label}` });
  }
  for (const item of reward.items) {
    amounts.push({ icon: "gift", label: item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name });
  }
  if (reward.play_credit > 0) {
    const credit = reward.play_credit === 1 ? "crédito" : "créditos";
    amounts.push({ icon: "play", label: `${reward.play_credit} ${credit} para brincar` });
  }
  return amounts;
}
