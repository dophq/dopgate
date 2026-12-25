// The numbers behind the console's dashboard, as the API answers them.
import { about, expect, step, test, useServer } from "../harness/index.ts";

const app = useServer();

test(
  "the overview follows a user, an agent and a change as they are made",
  {
    tag: ["@overview", "@smoke"],
    annotation: about(
      "GET /admin/overview answers totals, the newest changes, server details and setup progress. A new user who signs in and an agent an admin adds show up in the next answer, and so does the admin's change.",
    ),
  },
  async () => {
    const root = await app.root();
    const before = await step("GET /admin/overview on a new server", () =>
      root.api.get("/admin/overview"),
    );
    await step("It answers 200 OVERVIEW_FETCHED with nobody signed in yet", async () => {
      expect(before.status).toBe(200);
      expect(before.message).toBe("OVERVIEW_FETCHED");
      expect(before.data.users).toEqual({
        total: 0,
        new: 0,
        active: 0,
        unverified: 0,
        unverifiedNew: 0,
      });
      expect(before.data.agents).toEqual({ total: 0, used: 0, idle: [] });
      expect(before.data.setup).toEqual({
        rootEmail: root.email,
        emailReady: false,
        appNamed: false,
        firstSignIn: false,
        hasAgent: false,
      });
    });
    await step("The server details come with it", async () => {
      const health = await app.api.get("/health", { record: false });
      expect(before.data.server).toMatchObject({
        version: health.data.version,
        emailServer: null,
        signupOpen: true,
        admins: 1,
      });
      expect(Date.parse(before.data.server.signingKeyCreatedAt)).not.toBeNaN();
    });

    await app.user("ana");
    await root.api.must("POST", "/admin/agents", { name: "nightly-export" }, { record: false });
    const after = await step("Ana signs in, and root adds an agent", () =>
      app.service.get("/admin/overview"),
    );
    await step("The service key reads the new totals", async () => {
      expect(after.status).toBe(200);
      expect(after.data.users).toMatchObject({ total: 1, new: 1, active: 1 });
      expect(after.data.agents).toMatchObject({ total: 1, used: 0 });
      expect(after.data.setup).toMatchObject({ firstSignIn: true, hasAgent: true });
    });
    await step("The newest change is the agent, by root", async () => {
      expect(after.data.changes[0]).toMatchObject({
        action: "agent.created",
        actor: root.email,
        subject: "nightly-export",
        sections: null,
      });
      expect(after.data.changes[0].id).toMatch(/^aud_/);
    });
  },
);

test(
  "the overview reports locked accounts and missing email",
  {
    tag: ["@overview"],
    annotation: about(
      "Once a user has signed in, the overview's attention list says that email only reaches the server log. A user who gets their password wrong too often is listed as locked, with the time the lock ends.",
    ),
  },
  async () => {
    const root = await app.root();
    const bea = await app.user("bea");
    const before = await step("GET /admin/overview after a sign-in without an email server", () =>
      root.api.get("/admin/overview"),
    );
    await step("It lists the missing email server", async () => {
      expect(before.data.attention).toEqual([{ kind: "email_off", emailServer: null }]);
    });

    await step("Bea's password is wrong five times", async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const refused = await app.api.post("/auth/login", {
          email: bea.email,
          password: "not Bea's password",
        });
        expect(refused.status).toBe(401);
      }
    });
    const after = await step("GET /admin/overview again", () => root.api.get("/admin/overview"));
    await step("It names Bea's account and when it unlocks", async () => {
      const locked = after.data.attention.find(
        (item: { kind: string }) => item.kind === "accounts_locked",
      );
      expect(locked).toMatchObject({ count: 1, emails: [bea.email] });
      expect(Date.parse(locked.lastUnlocksAt)).toBeGreaterThan(Date.now());
    });
  },
);

test(
  "sign-ins and failures are counted per day, method, reason and hour",
  {
    tag: ["@overview"],
    annotation: about(
      "GET /admin/overview/sign-ins counts users signing in and wrong passwords from the audit log, by day, method, reason and hour of the week. Three months and more count by week or month. Days follow the time zone the reader asks for, and an unknown one is refused.",
    ),
  },
  async () => {
    const root = await app.root();
    const cal = await app.user("cal");
    const signIns = (query: string) => root.api.get(`/admin/overview/sign-ins${query}`);
    const before = await step("GET /admin/overview/sign-ins", () => signIns(""));
    await step("Cal signs in by password and gets it wrong twice", async () => {
      await app.api.must("POST", "/auth/login", { email: cal.email, password: cal.password });
      for (let attempt = 0; attempt < 2; attempt++) {
        const refused = await app.api.post("/auth/login", {
          email: cal.email,
          password: "not Cal's password",
        });
        expect(refused.status).toBe(401);
      }
    });
    const after = await step("GET /admin/overview/sign-ins again", () => signIns(""));
    await step("Today's bar has one more sign-in and two failures", async () => {
      expect(after.status).toBe(200);
      expect(after.message).toBe("SIGN_INS_FETCHED");
      expect(after.data.bars).toHaveLength(7);
      expect(after.data.signedIn - before.data.signedIn).toBe(1);
      expect(after.data.failed - before.data.failed).toBe(2);
      expect(after.data.bars.at(-1).failed).toBe(after.data.failed);
      expect(after.data.methods).toEqual([
        { method: "password", provider: null, count: after.data.signedIn },
      ]);
      expect(after.data.reasons).toEqual([{ reason: "password", count: after.data.failed }]);
    });
    await step("The hours add up to the same totals", async () => {
      const total = (field: "signedIn" | "failed") =>
        after.data.hours.reduce((sum: number, hour: any) => sum + hour[field], 0);
      expect(total("signedIn")).toBe(after.data.signedIn);
      expect(total("failed")).toBe(after.data.failed);
    });
    await step("A new server has no week before to compare with", async () => {
      expect(after.data.previous).toBeNull();
      expect(Date.parse(after.data.recordsFrom)).toBeLessThanOrEqual(Date.now());
    });

    await step("Thirty days in another time zone", async () => {
      const month = await signIns("?range=30d&tz=Asia/Jakarta");
      expect(month.status).toBe(200);
      expect(month.data.bars).toHaveLength(30);
    });
    await step("Longer ranges count by week or by month", async () => {
      const units: [string, number, string][] = [];
      for (const range of ["3m", "6m", "12m"]) {
        const { data } = await signIns(`?range=${range}`);
        units.push([data.unit, data.bars.length, range]);
      }
      expect(units).toEqual([
        ["week", 13, "3m"],
        ["week", 26, "6m"],
        ["month", 12, "12m"],
      ]);
    });
    await step("An unknown time zone answers 400", async () => {
      const refused = await signIns("?tz=Mars/Olympus");
      expect(refused.status).toBe(400);
      expect(refused.code).toBe("TIME_ZONE_INVALID");
    });
  },
);
