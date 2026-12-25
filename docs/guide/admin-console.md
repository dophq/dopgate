---
title: "Admin console"
description: "The admin console built into Dopgate: who can use it, what each page does, how it keeps you signed in, and how to turn it off."
---

# Admin console

The Dopgate binary has an admin console built in. It is served at the root of the public URL, such as `https://auth.example.com/`, next to the API. Root and admins sign in to it. Your app's users can't: the console only knows admin accounts, and a user's email and password get the same answer as a wrong password. See [Admins and users](/guide/admins-and-users).

## First visit

While the database has no root account, every page sends you to `/setup`. Paste the one-time setup token that the server printed at startup, then choose the root email and password. If you set `DOPGATE_ROOT_EMAIL`, root already exists and you go straight to the sign-in page; use the generated password from the log, as in the [quick start](/guide/quick-start#_3-copy-the-root-password).

The sign-in page is at `/sign-in` and accepts a password or an emailed code. After a sign-in it opens the page you asked for, or the **Dashboard**.

## Pages

The sidebar has the **Dashboard** at the top and groups the other pages under **Accounts** (Users, Agents, Admins), **Authentication** (Single sign-on, Email templates, Signing keys), and **Instance** (Settings, Audit log). Your own **Account** page and **Sign out** are in the account menu.

| Page | Path | What you do there |
| --- | --- | --- |
| Dashboard | `/dashboard` | See how sign-in is doing on this server. The console opens here. See [Dashboard](#dashboard). |
| Users | `/users` | Search your app's users by email or name, filter by status or to the ones locked out right now, and create users. |
| User | `/users/{id}` | Edit the display name, public metadata, and private metadata, and read the user metadata. See and disconnect the providers they sign in with. See and end sessions, see and revoke the user's personal tokens, and see the agents they own. Mark the email verified, send a password reset code, and turn off, turn on, or delete the account. |
| Agents | `/agents` | Every agent and its owner, with search and a status filter. Create an agent you own, with its capabilities; its token shows once. |
| Agent | `/agents/{id}` | The agent's owner, token, and capabilities. The owner edits it and regenerates the token; any admin turns it off, back on, or deletes it. |
| Admins | `/admins` | See root and every admin. Root adds admins and turns them off, back on, or removes them. |
| Single sign-on | `/sso` | See the providers your users can sign in with, their status, and how many accounts each one has linked. |
| Add provider | `/sso/new` | Pick a provider, follow the steps for its own console, paste the details, and run a test sign-in. See [Single sign-on](/guide/single-sign-on). |
| Provider | `/sso/{id}` | Test the provider, turn it on or off, choose who can sign in, replace its client secret, copy its start URL for your app, or remove it. |
| Email templates | `/templates` | See the six emails and which ones are customized. |
| Template | `/templates/{name}` | Edit the subject, HTML, and text, copy a variable's placeholder, preview the result, send a test to the test email address, or reset to the built-in version. |
| Settings | `/settings` | Sign-up rules, the minimum password length, codes and lockout, token lifetimes, whether users can make personal tokens and agents, and branding. The SMTP section is editable unless the server config names a server (`DOPGATE_SMTP_URL` or the config file), and has a button that sends a test email. Test emails go to root unless you save another address next to it. |
| Signing keys | `/keys` | See the active, retiring, and retired keys. Root can rotate the key here. |
| Audit log | `/audit` | Page through every recorded event, filter by action, actor, or IP address, and verify the hash chain. |
| Account | `/account` | Your own profile, password, email, and signed-in sessions. An admin without a password asks for an emailed code here to set one. |

The console only shows what your role allows. Every admin manages every user and can turn off or delete any agent. Only an agent's owner edits it or regenerates its token. Only root sees the actions on the Admins page and the rotate button, and nobody can change root from the console.

## Dashboard

Until the first user signs in to your app, the dashboard lists the setup steps: set up email, name your app, and sign in your first user. Adding an agent is optional.

After that it shows:

- How many users and agents there are, how many users were active in the last 7 days, and how many haven't confirmed their email. A user is active when one of their sessions was used, even if they signed out since.
- What needs attention, with a link to the page that helps. The table below lists what can show up.
- Sign-ins and failed tries per day, over 7 or 30 days, next to the same length of time before. Beside them is how people sign in: with a password, an emailed code, or one of your providers. Days start at midnight in your browser's time zone. **All activity** opens [Sign-in activity](#sign-in-activity).
- The latest five changes made by admins, setup, and the command line, including an admin's changes to their own account. Changes your backend makes to users with the service key are left out, because a busy app would push everything else off the list.
- Up to four agents that are over 30 days old and went unused for the last 30.
- The Dopgate version, the email server, whether sign-up is open, the age of the signing key, and the number of admins.

An open dashboard reads all this again every minute. The sign-in counts stay as they were, because counting takes longer; reload the page or pick another range for new ones.

| Under Needs attention | When it shows |
| --- | --- |
| Emails aren't going out | A user has signed in at least once, and no email server is set or its saved password can't be read. The password can't be read after `DOPGATE_SERVICE_KEY` changed. |
| Failed sign-ins from one address | An address had 20 or more wrong passwords or tries at a locked account in 24 hours, in your app or the console. An address where most accounts sign in fine is left out, because it's more likely an office or a proxy. |
| A refresh token was used twice | In the last 24 hours. Dopgate ended that session, in case the token was copied. |
| An admin account is locked | While it's locked. |
| Accounts are locked | While they're locked, unless the address above accounts for them. |
| Tries with an agent token that doesn't work | 10 or more in 24 hours with the same last four characters. |
| A sign-in provider is off | Its client ID or secret changed, which turns it off until you test it and turn it on again. |

The dashboard lists three warnings of a kind at most, and says how many more there are.

**Failed sign-ins from one address** opens the audit log with the failed sign-ins from that address, newest first. The log also shows failures from before those 24 hours and failed single sign-on tries, so it can list more than the warning counted. If the address tried both users and admins, it shows everything from that address. **Accounts are locked** opens Users with the status set to **Locked**. That list has every locked account, so it can be longer than the number on the dashboard, which leaves out the ones the address above accounts for. Both filters are part of the page's address, so you can bookmark the list or send the link to another admin.

Sign-in numbers come from the audit log, so they go back only as far as [your retention setting](/self-hosting/configuration#audit-retention) keeps records. Days before that say **No records**. The failed count is a little low: wrong emailed codes, password sign-ins for emails with no account, and the right password for a disabled or unconfirmed account aren't recorded, and people who cancelled at their provider or ran out of time there aren't counted.

Behind a proxy that isn't in `DOPGATE_TRUSTED_PROXIES`, every visitor seems to come from the same address. Set it, or one person's failed sign-ins get lost among everyone else's good ones.

The same numbers are in the API at `GET /api/v1/admin/overview` and `GET /api/v1/admin/overview/sign-ins`. See [the reference](/reference/api#overview).

### Sign-in activity

**All activity** on the Sign-ins panel opens the same counts over 30 days, 3, 6, or 12 months. Three and six months are counted by week, starting on Monday, and twelve by month. Comparing 12 months with the year before takes two years of audit records, and Dopgate keeps one by default. Set `DOPGATE_AUDIT_RETENTION_DAYS` to 731 or more to see it. The range is part of the address, so you can bookmark it or send the link to another admin.

**Why sign-ins fail** lists the five most common reasons and adds up the rest. The ones that start with **Single sign-on** are explained under [When a sign-in is refused](/guide/single-sign-on#when-a-sign-in-is-refused).

**Busy hours** adds up the range by weekday and hour in your browser's time zone. Lighter squares had more sign-ins. Pick **Failed** to see when tries fail: an attack at night stands out as one bright square, marked **Far above usual**. Point at a square, or move to it with the arrow keys, to see both numbers. With fewer than 50 tries in the range, the page says so instead of drawing the grid.

A long range takes longer to count. In a test on Postgres 14 with 2 million audit records, 30 days took about half a second and 12 months about four seconds.

## How it keeps you signed in

The console signs in through `/api/v1/console` and uses cookie sessions. It sends `X-Dopgate-Session: cookie` when it signs in and refreshes, and Dopgate keeps the refresh token in an HttpOnly cookie named `dopgate_console`, limited to the `/api/v1/console` path with `SameSite=Strict`. The cookie is marked `Secure` when the public URL starts with `https://`. The access token lives only in the page's memory and is refreshed when the page loads.

Because of the cookie, the console has to run on Dopgate's own origin. Serve Dopgate on its own host name, such as `auth.example.com`, rather than under a path of another site.

## Turning it off

Set `DOPGATE_WEB_UI=false`, or start with `dopgate serve --web-ui false`. The API keeps working, and every non-API path answers `404`. The Swagger UI at `/api/docs` has its own switch, `DOPGATE_DOCS`, which is off by default.

## Running the console from source

During development the console runs on Vite at `http://localhost:9000` and proxies `/api` and `/.well-known` to the API on port 8850. See the repository README for `bun run dev`.
