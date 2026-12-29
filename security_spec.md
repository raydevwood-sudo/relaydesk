# RelayDesk Security Specification (Payload-First TDD)

## 1. Data Invariants
1. A `Ticket` cannot exist without an existing `ClientOrg` (`orgId`) and `Project` (`projectId`) belonging to the operator workspace.
2. A Tier 1 support user can only read, list, create, and update tickets inside their assigned active `memberships/{uid}.orgId`. Revoking `active` or deleting `/memberships/{uid}` immediately removes access.
3. Internal operator comments (`visibility == 'internal'`) are never readable by Tier 1 users.
4. User email addresses (PII) live strictly under `/users/{uid}/private/info` and are readable only by the owner or verified admin.
5. Tickets created by Tier 1 users are forced to `status: 'open'`, `queue: 'intake'`, and `gitSyncState: 'not_synced'`.
6. Once a ticket reaches `status: 'closed'`, Tier 1 users cannot mutate it; only the verified admin can reopen or adjust it.
7. Non-secret plugin configurations live in `/plugins/{pluginId}` and are admin-only. API tokens and webhook secrets live exclusively in server-side `process.env`.
8. Admin privileges require `request.auth.token.email_verified == true` and either the configured bootstrap email (`raydevwood@gmail.com`) or an `/admins/{uid}` document.

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-org read/list**: Tier 1 user of `acme` lists `/tickets` with `orgId == 'northstar'` -> `PERMISSION_DENIED`.
2. **Self-assigned membership escalation**: Tier 1 user creates `/memberships/{self}` with `active: true, orgId: 'northstar'` -> `PERMISSION_DENIED`.
3. **Spoofed admin email (unverified)**: Auth token has `email: 'raydevwood@gmail.com'` with `email_verified: false` -> `PERMISSION_DENIED`.
4. **Status shortcut on create**: Tier 1 user creates ticket with `status: 'resolved'` or `queue: 'fix-queue'` -> `PERMISSION_DENIED`.
5. **Shadow field injection**: User creates ticket with extra field `isAdmin: true` or `shadowFlag: 1` -> `PERMISSION_DENIED`.
6. **Reporter spoofing**: User creates ticket with `reporterUid: 'other-user-uid'` -> `PERMISSION_DENIED`.
7. **ID poisoning**: User writes to `/tickets/${'a'.repeat(200)}` -> `PERMISSION_DENIED`.
8. **Value poisoning on update**: Tier 1 user updates `priority: 99999` or `description: 'x'.repeat(5000)` -> `PERMISSION_DENIED`.
9. **Closed-ticket tampering**: Tier 1 user updates a ticket whose existing `status == 'closed'` -> `PERMISSION_DENIED`.
10. **PII scrape**: Tier 1 user reads `/users/{otherUid}/private/info` -> `PERMISSION_DENIED`.
11. **Internal comment leak**: Tier 1 user lists comments with `visibility == 'internal'` on their own org's ticket -> `PERMISSION_DENIED`.
12. **Client timestamp forgery**: User creates ticket with backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.

## 3. Rule Verification Strategy
- All rules live in `DRAFT_firestore.rules` until ESLint (`@firebase/eslint-plugin-security-rules`) passes with zero errors and Red Team review confirms all 12 scenarios are rejected, then promoted to `firestore.rules` and deployed via `DeployRules`.
