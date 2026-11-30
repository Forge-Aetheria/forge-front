# Tasks: FE-IDENTITY: El avatar del usuario debe ser el logo del tenant para owners y el avatar de perfil para el resto

- **Ticket**: .agents/tickets/backlog/TICK-070-forge-front-fe-identity-el-avatar-del-usuario-debe-ser-el-lo.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-070/plan.md`
- **Date**: 2026-11-30

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 `src/utils/identityAvatar.ts` Create `normalizeRole`, `isOwnerRole` and `resolveIdentityAvatar({ role, tenantLogoUrl, userAvatarUrl, tenantName, userName })` returning `{ image, initials }` with the fallback chain (owner→tenant, non-owner→user, no cross-identity fallback). Covers REQ-U-001, REQ-U-002, REQ-U-003, REQ-U-004, REQ-S-001, REQ-N-002, REQ-N-003.
- [x] T002 `src/utils/identityAvatar.test.ts` Add the role matrix (`ADMIN`, `OWNER`, `VENTAS`, `COMPRAS`, `ALMACEN`, `CAJERO_POS`, `UNASSIGNED`) and fallback cases (no logo, no avatar, both empty, unknown role). Covers REQ-U-003, AC-004.
- [x] T003 [P] `src/components/layout/shared/UserDropdown.tsx` Use `resolveIdentityAvatar` (and `normalizeRole`/`isOwnerRole`) for the trigger and the menu header so both render the same image/initials for the role. Covers REQ-U-005, REQ-E-001, REQ-E-002, REQ-E-003, REQ-E-004, AC-001, AC-002.
- [x] T004 [P] `src/views/profile/UserProfileView.tsx` Use `resolveIdentityAvatar` for the profile card (owner→tenant logo, non-owner→personal avatar); compute admin with `isOwnerRole`; hide/disable the upload/remove controls and guard `persistTenantAvatar`/`handleRemoveTenantAvatar` for non-admins. Covers REQ-U-005, REQ-U-007, REQ-E-001, REQ-E-002, REQ-E-003, REQ-N-001, REQ-S-002, REQ-O-001, AC-001, AC-002, AC-003.
- [x] T005 [P] `src/views/settings/tabs/UsersManagementTab.tsx` Add a code comment documenting the per-row `avatarUrl` exception (directory of other users, not the authenticated user). Covers REQ-U-006, AC-005.

## Dependencies

- T002 depends on T001.
- T003 depends on T001.
- T004 depends on T001.
- T005 is independent (documentation only).
- T003, T004 and T005 may run in parallel (different files).

## Final verification

- [ ] Run `npx tsc --noEmit`.
- [ ] Run `npm run lint` on changed files.
- [ ] Run `npx tsx --test src/utils/identityAvatar.test.ts`.
- [ ] Confirm the trigger and menu header render the same image for the same role (AC-001, AC-002).
- [ ] Confirm a non-admin cannot upload/remove the logo (guard + hidden controls) (AC-003).
- [ ] Confirm `UsersManagementTab` still renders per-row `avatarUrl` (AC-005).
- [ ] Run `npm run e2e:mock` and confirm green.
