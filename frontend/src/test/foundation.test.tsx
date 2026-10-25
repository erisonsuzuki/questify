import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import Ajv from "ajv";
import identitySchema from "../../../contracts/identity.schema.json";
import eventSchema from "../../../contracts/event-envelope.schema.json";
import {
  BoundaryDatabase, acceptGeneration, identityGeneration, logoutEmptyFoundation,
  registerPendingWorkAdapter, refreshIdentity
} from "../boundary";
import { installGuidance, registerWorker } from "../pwa";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("foundation", () => {
  it("indexeddb_namespaces_remain_distinct", async () => {
    const db = new BoundaryDatabase(`test-${crypto.randomUUID()}`);
    try {
      await db.namespaces.bulkPut([
        { namespace: "user:a", sealed: true },
        { namespace: "user:b", sealed: false }
      ]);
      expect((await db.namespaces.get("user:a"))?.sealed).toBe(true);
      expect((await db.namespaces.get("user:b"))?.sealed).toBe(false);
    } finally {
      await db.delete();
    }
  });

  it("identity_schema_rejects_owner_extras", () => {
    const validate = new Ajv().compile(identitySchema);
    const valid = {
      user: null,
      capabilities: { online_authority: false, verified_account: false },
      csrf_token: "token"
    };
    expect(validate(valid)).toBe(true);
    expect(validate({ ...valid, owner_id: "forged" })).toBe(false);
  });

  it("future_envelope_requires_identity", () => {
    const validate = new Ajv().compile(eventSchema);
    expect(validate({
      schema_version: 1,
      event_id: "00000000-0000-4000-8000-000000000001",
      user_id: "00000000-0000-4000-8000-000000000002",
      type: "contract.probe",
      entity_id: "00000000-0000-4000-8000-000000000003",
      occurred_at: "2026-10-24T12:00:00Z",
      expected_version: 0,
      payload: {}
    })).toBe(true);
    expect(validate({ schema_version: 1, payload: {} })).toBe(false);
  });

  it("brand_and_capability_fallback_visible", () => {
    render(<p>{installGuidance("Firefox Desktop", false)}</p>);
    expect(screen.getByText(/continue pelo site/)).toBeVisible();
    expect(installGuidance("iPhone", false)).toContain("Adicionar à Tela de Início");
    expect(installGuidance("Chrome", true)).toContain("modo instalado");
  });

  it("worker_registration_fails_safely", async () => {
    vi.stubGlobal("isSecureContext", false);
    expect(await registerWorker()).toBeNull();
    const register = vi.fn().mockRejectedValue(new Error("unavailable"));
    vi.stubGlobal("navigator", { serviceWorker: { register } });
    vi.stubGlobal("isSecureContext", true);
    expect(await registerWorker()).toBeNull();
    expect(register).toHaveBeenCalledWith("/service-worker.js", { scope: "/" });
    vi.stubGlobal("navigator", {});
    expect(await registerWorker()).toBeNull();
  });
});

it("pending_work_blocks_cleanup_and_preserves_namespace", async () => {
  const originalLocks = Object.getOwnPropertyDescriptor(navigator, "locks");
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: { request: async (_name: string, callback: () => Promise<void>) => callback() }
  });
  const id = crypto.randomUUID();
  const namespace = `user:${id}`;
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
    JSON.stringify({
      user: { id, kind: "guest", namespace },
      capabilities: { online_authority: true, verified_account: false },
      csrf_token: "test-csrf"
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  ));
  const unregister = registerPendingWorkAdapter({ count: async () => 1 });
  const observer = new BoundaryDatabase();
  try {
    await refreshIdentity();
    const generation = identityGeneration();
    const before = await observer.namespaces.get(namespace);
    expect(before?.sealed).toBe(false);
    fetchMock.mockClear();
    await expect(logoutEmptyFoundation()).rejects.toThrow("pending_work_handoff_required");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(acceptGeneration(generation)).toBe(true);
    expect(await observer.namespaces.get(namespace)).toEqual(before);
  } finally {
    unregister();
    fetchMock.mockRestore();
    if (originalLocks) Object.defineProperty(navigator, "locks", originalLocks);
    else Reflect.deleteProperty(navigator, "locks");
    globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
    await vi.waitFor(async () => {
      expect((await observer.namespaces.get(namespace))?.sealed).toBe(true);
    });
    await observer.namespaces.delete(namespace);
    observer.close();
  }
});
