import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import type { Agent } from "~/services/types";
import { deferred, mountController, settle } from "~/tests/mount-controller";
import { admin, apiError, root, signInAs } from "~/tests/fixtures";
import { useAgentController } from "./Agent.controller";

const { push, route } = vi.hoisted(() => ({
  push: vi.fn(),
  route: { params: { id: "agt_invoice" } as Record<string, string> },
}));
vi.mock("vue-router", () => ({
  useRouter: () => ({ push }),
  useRoute: () => route,
}));
vi.mock("~/services/admin.api");

const agent: Agent = {
  id: "agt_invoice",
  name: "invoice-bot",
  description: "Posts invoices",
  owner: { id: root.id, kind: "admin", email: root.email },
  capabilities: { invoices: "read", max_amount: 500 },
  status: "active",
  lastFour: "3f9c",
  lastUsedAt: null,
  createdAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-01T10:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(adminApi.fetchAgent).mockResolvedValue(agent);
  vi.mocked(adminApi.listAuditEvents).mockResolvedValue({
    items: [],
    nextCursor: null,
  });
});

async function mountPage(viewer = root) {
  signInAs(viewer);
  const mounted = mountController(useAgentController);
  await settle();
  return mounted;
}

const mountAs = async (viewer = root) => (await mountPage(viewer)).controller;

describe("useAgentController", () => {
  it("loads the agent into editable drafts for its owner", async () => {
    const c = await mountAs(root);
    expect(c.isOwner.value).toBe(true);
    expect(c.name.value).toBe("invoice-bot");
    expect(c.capabilities.value).toEqual([
      { key: "invoices", type: "text", value: "read" },
      { key: "max_amount", type: "number", value: "500" },
    ]);
    expect(c.capabilitiesDirty.value).toBe(false);
  });

  it("shows another admin the agent read-only", async () => {
    const c = await mountAs(admin);
    expect(c.isOwner.value).toBe(false);
  });

  it("saves capabilities as a flat object", async () => {
    vi.mocked(adminApi.updateAgent).mockResolvedValue({
      ...agent,
      capabilities: { invoices: "write", max_amount: 500 },
    });
    const c = await mountAs(root);
    c.capabilities.value = [
      { key: "invoices", type: "text", value: "write" },
      { key: "max_amount", type: "number", value: "500" },
    ];
    expect(c.capabilitiesDirty.value).toBe(true);
    await c.saveCapabilities();
    expect(adminApi.updateAgent).toHaveBeenCalledWith(agent.id, {
      capabilities: { invoices: "write", max_amount: 500 },
    });
    expect(c.notice.value).toMatch(/next access token/);
  });

  it("discards unsaved edits back to the saved agent", async () => {
    const c = await mountAs(root);
    c.name.value = "Not Valid";
    c.description.value = "Something else";
    await c.saveDetails();
    expect(c.nameError.value).toMatch(/lowercase/);
    c.discardDetails();
    expect(c.name.value).toBe("invoice-bot");
    expect(c.description.value).toBe("Posts invoices");
    expect(c.nameError.value).toBeNull();
    expect(c.detailsDirty.value).toBe(false);

    c.capabilities.value = [{ key: "bad key", type: "text", value: "x" }];
    await c.saveCapabilities();
    expect(c.capabilityErrors.value[0]).toBeTruthy();
    c.discardCapabilities();
    expect(c.capabilities.value).toEqual([
      { key: "invoices", type: "text", value: "read" },
      { key: "max_amount", type: "number", value: "500" },
    ]);
    expect(c.capabilityErrors.value).toEqual({});
    expect(c.error.value).toBeNull();
    expect(c.capabilitiesDirty.value).toBe(false);
    expect(adminApi.updateAgent).not.toHaveBeenCalled();
  });

  it("regenerates the token after asking and reveals it once", async () => {
    vi.mocked(adminApi.regenerateAgent).mockResolvedValue({
      token: "dga_new",
      agent: { ...agent, lastFour: "a1b2" },
    });
    const c = await mountAs(root);
    c.ask("regenerate");
    await c.confirm();
    expect(adminApi.regenerateAgent).toHaveBeenCalledWith(agent.id);
    expect(c.revealed.value).toBe("dga_new");
    c.closeRevealed();
    expect(c.revealed.value).toBeNull();
  });

  it("lets any admin turn it off, and shows a refusal in the dialog", async () => {
    vi.mocked(adminApi.disableAgent).mockResolvedValue({
      ...agent,
      status: "disabled",
    });
    const c = await mountAs(admin);
    c.ask("disable");
    await c.confirm();
    expect(adminApi.disableAgent).toHaveBeenCalledWith(agent.id);
    expect(c.confirming.value).toBeNull();

    vi.mocked(adminApi.deleteAgent).mockRejectedValue(
      apiError(403, "AUTHORIZATION_DENIED", "Only admins in the console."),
    );
    c.ask("delete");
    await c.confirm();
    expect(c.confirming.value).toBe("delete");
    expect(c.confirmError.value).toBe("Only admins in the console.");
  });

  it("deletes and goes back to the list", async () => {
    vi.mocked(adminApi.deleteAgent).mockResolvedValue(null);
    const c = await mountAs(root);
    c.ask("delete");
    await c.confirm();
    expect(push).toHaveBeenCalledWith({ name: "agents" });
  });

  it("leaves an admin alone who left before the delete was done", async () => {
    const { promise, resolve } = deferred<null>();
    vi.mocked(adminApi.deleteAgent).mockReturnValue(promise);
    const { controller, unmount } = await mountPage();
    controller.ask("delete");
    const deleting = controller.confirm();
    unmount();
    resolve(null);
    await deleting;
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps the page and its drafts when reading the agent again fails", async () => {
    const c = await mountAs();
    c.name.value = "billing-bot";
    vi.mocked(adminApi.fetchAgent).mockRejectedValue(new TypeError());
    await c.reload();
    expect(c.loadError.value).toBeNull();
    expect(c.name.value).toBe("billing-bot");
  });

  it("says so when the agent was deleted meanwhile", async () => {
    const c = await mountAs();
    vi.mocked(adminApi.fetchAgent).mockRejectedValue(
      apiError(404, "NOT_FOUND", "No agent has this ID."),
    );
    await c.reload();
    expect(c.loadError.value).toBe("No agent has this ID.");
  });
});
