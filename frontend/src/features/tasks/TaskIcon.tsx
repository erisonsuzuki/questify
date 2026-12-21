import type { Category } from "./attributes";

const paths = {
  trail: "M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17",
  list: "M9 5h12M9 12h12M9 19h12M2 5l1.5 1.5L6 3M2 12l1.5 1.5L6 10M2 19l1.5 1.5L6 17",
  trophy: "M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v1q0 5 5 5M17 5h4v1q0 5-5 5M12 14v5M7 21h10M10 19h4",
  plus: "M12 4v16M4 12h16",
  close: "M5 5l14 14M19 5L5 19",
  check: "M4 12l5 5L20 6",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  calendar: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4M17 3v4M3 10h18M8 15h.2M12 15h.2M16 15h.2",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
  star: "M12 2l3 6.3 7 .9-5.2 5 1.4 7-6.2-3.4-6.2 3.4 1.4-7-5.2-5 7-.9z",
  leaf: "M20 3C17 6 1 3 5 18c15 5 16-9 15-15ZM3 21L15 10",
  gift: "M3 10h18v11H3zM2 7h20v4H2zM12 7v14M12 7C0 7 7-4 12 7c12 0 5-11 0 0",
  play: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M10 8l6 4-6 4z",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  home: "M2 11l10-9 10 9M5 9v12h5v-7h4v7h5V9",
  heart: "M12 21L3 12C-3 4 8 0 12 7c4-7 15-3 9 5Z",
  work: "M4 7h16v11H4zM2 21h20M9 4h6",
  moon: "M20.8 14A9 9 0 1 1 10 3.2 8 8 0 0 0 20.8 14Z",
  flag: "M5 22V3m0 1c5-5 10 5 15 0v11c-5 5-10-5-15 0",
  edit: "M4 16L17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM15 5l4 4",
  more: "M5 12h.1M12 12h.1M19 12h.1",
  restore: "M4 4v6h6M4 10a9 9 0 1 1 1 8",
  delete: "M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7M14 10v7"
};

export const categoryIcons: Record<Category, keyof typeof paths> = {
  casa: "home", autocuidado: "heart", rotina: "moon", estudo: "book",
  trabalho: "work", exercicio: "heart", projetos: "flag", other: "flag"
};

export function TaskIcon({ name }: { name: keyof typeof paths }) {
  return <svg className="desktop-task-icon" aria-hidden="true" viewBox="0 0 24 24" data-icon={name}>
    <path d={paths[name]} />
  </svg>;
}
