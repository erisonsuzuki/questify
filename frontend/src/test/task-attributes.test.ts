import { expect, it } from "vitest";
import {
  deadlineCandidates, deadlineUtc, deadlineLabel, validateTask, rewardPreview,
  type TaskAttributes
} from "../features/tasks/attributes";

const attrs = (): TaskAttributes => ({
  title: "Lavar a louça", description: "Copos e pratos", category: "casa",
  due_at: null, time_zone: "America/Sao_Paulo", estimate_minutes: 15, priority: "media"
});

it("offline_deadline_roundtrip_serialization", () => {
  const utc = deadlineUtc("2026-11-01T18:00", "America/Sao_Paulo");
  expect(utc).toBe("2026-11-01T21:00:00.000Z");
  const stored = JSON.parse(JSON.stringify({ ...attrs(), due_at: utc })) as TaskAttributes;
  expect(deadlineLabel(stored.due_at, stored.time_zone)).toContain("18:00");
  deadlineLabel(stored.due_at, "UTC");
  expect(stored.due_at).toBe("2026-11-01T21:00:00.000Z");
});

for (const title of ["", "   ", "\u00a0", "x".repeat(121)]) {
  it(`invalid_title_contract_${JSON.stringify(title.slice(0, 4))}`, () => {
    expect(() => validateTask({ ...attrs(), title })).toThrow("título");
  });
}

it("unicode_limits_and_optional_attributes", () => {
  expect(validateTask({ ...attrs(), title: "😀".repeat(120) }).title).toHaveLength(240);
  expect(() => validateTask({ ...attrs(), description: "x".repeat(10_001) })).toThrow("descrição");
  expect(validateTask({ ...attrs(), estimate_minutes: null, priority: null }).priority).toBeNull();
  expect(() => validateTask({ ...attrs(), estimate_minutes: 1.5 })).toThrow("estimativa");
  expect(() => validateTask({ ...attrs(), estimate_minutes: -1 })).toThrow("estimativa");
});

it("dst_gaps_reject_and_repeated_times_require_choice", () => {
  expect(deadlineCandidates("2026-03-08T02:30", "America/New_York")).toEqual([]);
  expect(() => deadlineUtc("2026-03-08T02:30", "America/New_York")).toThrow("não existe");
  const choices = deadlineCandidates("2026-11-01T01:30", "America/New_York");
  expect(choices).toEqual(["2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z"]);
  expect(() => deadlineUtc("2026-11-01T01:30", "America/New_York")).toThrow("duas vezes");
  expect(deadlineUtc("2026-11-01T01:30", "America/New_York", choices[1])).toBe(choices[1]);
  expect(deadlineUtc("2026-11-01T18:00", "Asia/Kathmandu")).toBe("2026-11-01T12:15:00.000Z");
});

it("preview_is_not_a_grant", () => {
  expect(rewardPreview("casa")).toContain("10 XP + 5 folhas; comida");
  expect(rewardPreview("casa")).toContain("Bambu");
  expect(rewardPreview("trabalho")).toContain("Teclado mini");
  expect(rewardPreview("estudo")).not.toContain("Teclado mini");
  expect(rewardPreview("projetos")).toContain("Mapa");
  expect(rewardPreview("exercicio")).toContain("energia");
  expect(rewardPreview("other")).toContain("sem prêmio adicional");
  expect(rewardPreview("casa")).toContain("Nenhum prêmio foi concedido");
});
