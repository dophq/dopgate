/** The sidebar's pages. Each lives at `/<name>`. */
export type PageName =
  | "dashboard"
  | "users"
  | "agents"
  | "sso"
  | "templates"
  | "admins"
  | "settings"
  | "keys"
  | "audit";

export interface SidebarSection {
  /** Null for the links above the first group. */
  label: string | null;
  items: { name: PageName; label: string }[];
}

export const SIDEBAR: SidebarSection[] = [
  { label: null, items: [{ name: "dashboard", label: "Dashboard" }] },
  {
    label: "Accounts",
    items: [
      { name: "users", label: "Users" },
      { name: "agents", label: "Agents" },
      { name: "admins", label: "Admins" },
    ],
  },
  {
    label: "Authentication",
    items: [
      { name: "sso", label: "Single sign-on" },
      { name: "templates", label: "Email templates" },
      { name: "keys", label: "Signing keys" },
    ],
  },
  {
    label: "Instance",
    items: [
      { name: "settings", label: "Settings" },
      { name: "audit", label: "Audit log" },
    ],
  },
];

const PAGE_NAMES = new Set<string>(
  SIDEBAR.flatMap((section) => section.items.map((item) => item.name)),
);

export function isPageName(value: string | undefined): value is PageName {
  return value !== undefined && PAGE_NAMES.has(value);
}
