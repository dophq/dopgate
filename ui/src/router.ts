import { createRouter, createWebHistory } from "vue-router";
import { guard } from "./router.guards";

/** Route table for the Dopgate admin console. */
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", redirect: { name: "dashboard" } },
    {
      path: "/setup",
      name: "setup",
      component: () => import("~/pages/Setup/Setup.page.vue"),
      meta: { public: true },
    },
    {
      path: "/sign-in",
      name: "sign-in",
      component: () => import("~/pages/SignIn/SignIn.page.vue"),
      meta: { public: true, guestOnly: true },
    },
    {
      path: "/dashboard",
      name: "dashboard",
      component: () => import("~/pages/Dashboard/Dashboard.page.vue"),
    },
    {
      path: "/dashboard/sign-ins",
      name: "sign-in-activity",
      component: () => import("~/pages/SignInActivity/SignInActivity.page.vue"),
    },
    {
      path: "/users",
      name: "users",
      component: () => import("~/pages/Users/Users.page.vue"),
    },
    {
      path: "/users/:id",
      name: "user",
      component: () => import("~/pages/User/User.page.vue"),
    },
    {
      path: "/agents",
      name: "agents",
      component: () => import("~/pages/Agents/Agents.page.vue"),
    },
    {
      path: "/agents/:id",
      name: "agent",
      component: () => import("~/pages/Agent/Agent.page.vue"),
    },
    {
      path: "/admins",
      name: "admins",
      component: () => import("~/pages/Admins/Admins.page.vue"),
    },
    {
      path: "/sso",
      name: "sso",
      component: () => import("~/pages/SsoProviders/SsoProviders.page.vue"),
    },
    {
      path: "/sso/new",
      name: "sso-new",
      component: () => import("~/pages/SsoProviderNew/SsoProviderNew.page.vue"),
    },
    {
      path: "/sso/:id",
      name: "sso-provider",
      component: () => import("~/pages/SsoProvider/SsoProvider.page.vue"),
    },
    {
      path: "/templates",
      name: "templates",
      component: () => import("~/pages/Templates/Templates.page.vue"),
    },
    {
      path: "/templates/:name",
      name: "template",
      component: () => import("~/pages/Template/Template.page.vue"),
    },
    {
      path: "/settings",
      name: "settings",
      component: () => import("~/pages/Settings/Settings.page.vue"),
    },
    {
      path: "/keys",
      name: "keys",
      component: () => import("~/pages/Keys/Keys.page.vue"),
    },
    {
      path: "/audit",
      name: "audit",
      component: () => import("~/pages/Audit/Audit.page.vue"),
    },
    {
      path: "/account",
      name: "account",
      component: () => import("~/pages/Account/Account.page.vue"),
    },
    {
      path: "/:pathMatch(.*)*",
      name: "not-found",
      component: () => import("~/pages/NotFound/NotFound.page.vue"),
      meta: { public: true },
    },
  ],
});

router.beforeEach(guard);
