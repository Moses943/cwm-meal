# CWEMS – Cornerstone Widows Empowerment & Monitoring System

Status: all 25 modules are built and connected to the database. Targets are editable in System Settings.

## What works now
- Email/password sign-in (Supabase Auth), password-reset email, all pages behind login.
- The 7 management positions (Founder, Co-Founder, Project Director, Project Coordinator, Secretary, Accounts Officer, M&E Officer) plus an Administrator, each with its own permissions; Row Level Security on every table.
- Beneficiary registration with automatic IDs `CWM-2026-001, 002, …` (counter is atomic).
- **Duplicate NRC is refused** (any format: `123456/12/1`, `123456121`, `123456-12-1`) by a database UNIQUE constraint, checked inside one transaction. The form also warns when you leave the NRC box.
- NRCs are stored in a separate table that field officers cannot read back.
- Beneficiary list with search (name, ID, community, district), DD/MM/YYYY dates.
- Corrections need a reason; old value, new value, user and time go to an append-only audit log. Beneficiaries cannot be hard-deleted.
- Cohorts with 6-month end-date calculation; one enrolment per widow per cohort; enrolment approver must differ from requester.
- Dashboard counts and circular indicators come from the database (shows 0 / "–" when empty).

## Not built yet
Mobilisation, questionnaires/baseline, training, welfare (K500 ledger), food, business, follow-ups, M&E indicators, progress dashboards, testimonials, endline, graduation, certificates, post-graduation, reports/exports, user-management screen, settings screen, audit screen, backups. Also not yet built for registration: photo/consent upload and the enrol/approve screen (the database rules for enrolment exist and are tested).

## Setup
1. In Supabase **SQL Editor**, run `supabase/1-run-first-schema.sql`, then `3a-roles-step1.sql` (alone), then `3b-4-5-combined.sql`. Everything is created in its own `cwems` schema, so it can share a project with other apps. In Supabase Data API settings, expose the `cwems` schema, its tables, and the functions register_beneficiary, nrc_exists, correct_beneficiary, grant_role, pending_signups (not beneficiary_counters).
2. **Settings -> API -> Exposed schemas**: add `cwems` and save. (Without this the app cannot reach the data.)
3. **Authentication -> Users -> Add user** (tick auto-confirm) for yourself.
4. Edit the email and name in `supabase/2-after-first-login-user.sql` and run it. This makes you System Administrator and creates Cohort 1.
5. `cp .env.example .env.local`, fill in the project URL and **anon** key (Settings -> API). Never use the service-role key in this app.
6. `npm install && npm run dev`, open http://localhost:3000.

Only people added with `cwems.add_staff(...)` can use CWEMS. Other users of the same Supabase project (for example website sign-ups) have no access.

## Deploy (Vercel)
Import the GitHub repo, add the two `NEXT_PUBLIC_SUPABASE_*` variables, deploy. In Supabase → Authentication → URL Configuration, add your Vercel URL as Site URL and redirect URL.

## Tests
`npm run test:db` applies the migration to an in-memory Postgres twice and runs 107 checks (duplicate NRC, IDs, RLS by role, audit, enrolment rules).
These tests do **not** replace testing on your real Supabase project. See `docs/TESTING.md`.

## Roles and what they can do
| Position | Can do |
|---|---|
| Founder | View everything, including NRCs and the audit log (read only) |
| Co-Founder | View everything, including NRCs and the audit log (read only) |
| Project Director | Full rights: every permission in the system, including staff and roles (also Administrators), settings, audit log and all approvals. Cannot approve a request they made themselves or change their own role |
| Project Coordinator | Register, correct and view beneficiaries (incl. NRC); request enrolment; manage training |
| Secretary | Register, correct and view beneficiary records (incl. NRC) |
| Accounts Officer | View beneficiaries; record financial distributions (cannot approve) |
| M&E Officer | View beneficiaries; manage indicators/assessments/verification; view audit log |
| Administrator | Manage users, roles, settings; no programme or beneficiary data access |
Recording and approving money are always separate people.

## Adding staff
New staff open the sign-in page, tap **Request access**, and create an account. They see nothing until the Project Director opens **Staff and User Management** and gives them a role. The Director can also deactivate staff. The Project Director and the Administrator can create or change an Administrator.

## Step 8 – People, access, accounts, budgets, performance
Run `supabase/8-people-finance.sql`, expose the new tables/functions in Settings > Data API, then `notify pgrst, 'reload schema';`.

## Step 9
Run supabase/9-director-approvals.sql after steps 7 and 8. The Project Director may approve their own enrolment, graduation, plan and testimonial requests.

## Step 10
Run supabase/10-registration-form.sql (full registration form, programmes). Expose beneficiary_profiles, beneficiary_programmes and register_full in the Data API, then reload the schema.

## Step 11
Run 11a-new-positions-step1.sql ALONE, then 11b-new-positions-step2.sql. Adds the Media and Community Mobilizer positions and the Staff Email Directory.

## Step 13
Run supabase/13-change-requests.sql: edits and deletes become requests the Director approves. New staff emails must be firstnamecwm26@gmail.com. Expose change_requests, request_change, decide_change, cancel_change in the Data API.

## Step 14
Run supabase/14-remove-staff.sql (remove a person who stopped working; cancel unused invitations). Expose remove_staff and cancel_invite.

## Step 15
Run supabase/15-online-status.sql (green dot: who is online). Expose presence and touch_presence.

## Step 16
Run supabase/16-direct-enrolment-any-email.sql: widows are enrolled at registration with no approval; any email the Director registers may be used.

## Messages (step 17)
Run `supabase/17-messages.sql`, expose tables `messages`, `chat_reads` and functions `send_message`, `mark_chat_read`, `unread_counts`, `chat_people`, `is_active_staff` in Settings > Data API, then run `notify pgrst, 'reload schema';` alone. Check Storage has a private bucket `chat`.

## Clear Data (step 18)
Run `supabase/18-clear-data.sql`, expose functions `clear_counts`, `clear_data`, `clear_groups`, reload schema. Director only. Staff, rights, settings and the audit log are never cleared.

## Registration extras (step 19)
Run `supabase/19-registration-extras.sql` (or RUN-ALL-steps-8-to-24.sql). Expose tables `beneficiary_documents`, `registration_review` and functions `add_beneficiary_document`, `set_registration_review`, `update_beneficiary_profile`, `entry_summary`. Check Storage has a private bucket `beneficiary-docs`.

## Staff logins (step 20)
Run `supabase/20-staff-logins.sql`. Expose functions `create_staff_account`, `reset_staff_password`, `default_password_users`. The Director creates a login in Users; default password `Cwms@2026`; only the Director resets passwords.

## Module tabs (step 21)
Run `supabase/21-module-records.sql`. Expose table `module_records` and functions `save_record`, `archive_record`, `can_do`, `login_history`. All data-entry and report tabs run from `src/lib/tabs.ts` through `/t/<tab>`. Records are never hard-deleted: Delete archives with a reason and the audit log keeps it.

## Accounts, stage 1 (step 22)
Run `supabase/22-accounts-funding.sql`. Expose tables `donors`, `funding_receipts`, `funding_documents` and functions `central_balance`, `add_donor`, `record_funding`, `confirm_receipt`, `reverse_receipt`, `add_funding_document`, `central_summary`, `merge_old_finance`. Central funding is visible only with `accounts.central_view` (Project Director, Founder, Co-Founder, Accounts Officer). Storage bucket `accounts-docs` is private.

## Graduation approval fix (step 23)
Run `supabase/23-graduation-fix.sql` (or RUN-ALL-steps-8-to-24.sql). No Data API change. If approval fails, the real reason now appears on screen.

## Online bar (step 24)
Run `supabase/24-online-people.sql`. Expose function `online_people`. The green bar at the top shows who is online (names only).
