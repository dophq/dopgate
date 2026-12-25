import { beforeEach, describe, expect, it, vi } from "vitest";
import { listUsers } from "./admin.api";
import { api } from "./api";

vi.mock("./api");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("listUsers", () => {
  it.each([
    ["locked", { status: null, locked: true }],
    ["disabled", { status: "disabled", locked: null }],
  ] as const)("asks the server for %s accounts", async (status, sent) => {
    await listUsers({ search: "", status }, null);
    expect(api).toHaveBeenCalledWith(
      "/admin/users",
      expect.objectContaining({ query: expect.objectContaining(sent) }),
    );
  });
});
