# Technical Plan: FE-IDENTITY: El avatar del usuario debe ser el logo del tenant para owners y el avatar de perfil para el resto

- **Ticket**: .agents/tickets/backlog/TICK-070-forge-front-fe-identity-el-avatar-del-usuario-debe-ser-el-lo.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-070/spec.md`
- **Date**: 2026-11-30

## Summary

Introduce a single visual-identity resolver (`resolveIdentityAvatar`) plus a normalized-role helper, and
apply them consistently to the authenticated-user surfaces (`UserDropdown` trigger + menu header,
`UserProfileView` card), while keeping per-row avatars in `UsersManagementTab` and restricting tenant
logo editing to `ADMIN`/`OWNER` with both UI and write-guard. The legacy `localStorage` logo source is
kept but wrapped behind the resolver for a future backend-backed source.

Requirement coverage:

- `REQ-U-001..004` → `resolveIdentityAvatar` + `normalizeRole`/`isOwnerRole`.
- `REQ-U-005` → apply in `UserDropdown` (trigger + header) and `UserProfileView`.
- `REQ-U-006` → `UsersManagementTab` unchanged (documented exception).
- `REQ-U-007`, `REQ-N-001`, `REQ-S-002` → hide/disable + guard `persistTenantAvatar`.
- `REQ-E-001..003` → resolver outputs the correct image/initials per role and fallback.
- `REQ-E-004` → existing `TENANT_AVATAR_UPDATED_EVENT` already refreshes subscribers; no change needed.
- `REQ-N-002/003` → fallback chain prevents cross-identity fallback.
- `REQ-O-001` → optional `iam:settings:manage` source (only if available).

## Technical context

- **Stack**: Next.js App Router + TypeScript, MUI; `UserDropdown` (client) uses `useAuth().user` and
  `settingsService.getUserProfile()` (`UserProfile.rol: SystemRole`); `UserProfileView` loads
  `getUserProfile()` + `getCompanySettings()`.
- **Types**: `SystemRole = 'ADMIN' | 'VENTAS' | 'COMPRAS' | 'ALMACEN' | 'CAJERO_POS' | 'UNASSIGNED'`
  (no `OWNER`); `AuthenticatedUser.role?/roles?`; `UserProfile.avatarUrl` and `rol`.
- **Logo source**: `settingsService.getCompanySettings().logoUrl` and
  `updateCompanySettings({ logoUrl })`, persisted to `localStorage` (`company.profile`); the service
  dispatches `TENANT_AVATAR_UPDATED_EVENT` on update.
- **Existing helper**: `src/utils/tenantAvatar.ts` exports `getTenantInitials` and the event constant.
- **Tests**: repo uses `node:test` + `tsx` for unit tests (see `dateFormatter.test.ts`); Playwright for
  e2e (`e2e:mock`, `e2e:live`).
- **Constraints**: no backend/contract changes; no persistence migration; preserve existing fallback
  UX; keep `UsersManagementTab` per-row avatars.

## Architecture decisions

- **ADR-001: One resolver returning `{ image, initials }`, not just a URL.** Rationale: surfaces need
  both the image and the fallback initials; returning both prevents re-deriving initials per surface.
  Rejected alternative: a URL-only helper (each surface would re-implement initials logic).
- **ADR-002: Centralize role normalization in the same module (`normalizeRole`, `isOwnerRole`).**
  Rationale: `UserDropdown` and `UserProfileView` currently derive roles differently. Rejected
  alternative: keep local per-component normalization (divergence).
- **ADR-003: Enforce logo editing with UI hide/disable AND a guard in `persistTenantAvatar`.**
  Rationale: hiding a button is not a security boundary. Rejected alternative: UI-only restriction.
- **ADR-004: Keep the `localStorage` logo source, passed into the resolver as an argument.** Rationale:
  moving persistence to the backend is out of scope; the resolver stays source-agnostic. Rejected
  alternative: migrate persistence in this ticket (cross-repo, TICK-014 legacy surface).

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Utility | `src/utils/identityAvatar.ts` (new) | `normalizeRole`, `isOwnerRole`, `resolveIdentityAvatar({ role, tenantLogoUrl, userAvatarUrl, tenantName, userName })` returning `{ image, initials }`. |
| Utility tests | `src/utils/identityAvatar.test.ts` (new) | Role matrix + fallback matrix (no logo, no avatar, both empty, unknown/UNASSIGNED, OWNER). |
| Layout | `src/components/layout/shared/UserDropdown.tsx` | Use `resolveIdentityAvatar` for the trigger and the menu header so both render the same image/initials for the role; replace `effectiveRole`/`isAdmin` with `normalizeRole`/`isOwnerRole`. |
| Profile | `src/views/profile/UserProfileView.tsx` | Use the resolver for the profile card (owner → tenant logo, non-owner → personal avatar); compute admin via `isOwnerRole`; hide/disable upload/remove controls and guard `persistTenantAvatar`/`handleRemoveTenantAvatar` for non-admins. |
| Directory | `src/views/settings/tabs/UsersManagementTab.tsx` | No functional change; add a comment documenting that per-row `avatarUrl` is the individual avatar (exception). |
| Service/types | `src/services/settingsService.ts`, `src/types/settingsTypes.ts` | No change required; optionally add an `IdentityAvatar` type only if the resolver result is typed in `settingsTypes`. |
| Product/backend | `src/**` (others), backend | No changes. |

## Cross-sidecar integration

No `contract.md` and no backend changes. The resolver accepts `tenantLogoUrl`/`userAvatarUrl` as
arguments, so it can later consume a backend-backed logo without further surface changes (the
persistence migration is a separate provider ticket).

## Testing strategy

- **Unit**: `npx tsx --test src/utils/identityAvatar.test.ts` covering the role matrix
  (`ADMIN`, `OWNER`, `VENTAS`, `COMPRAS`, `ALMACEN`, `CAJERO_POS`, `UNASSIGNED`) and fallbacks.
- **Static**: `npx tsc --noEmit` and `npm run lint` on changed files.
- **Component/manual**: with the seeded admin, the trigger/menu/profile show the tenant logo; simulate
  a non-admin role (or reason from the resolver tests) and confirm the personal avatar/initials path.
- **Regression**: `npm run e2e:mock` stays green; `UsersManagementTab` still renders per-row avatars.
- **Edit restriction**: verify a non-admin cannot invoke `updateCompanySettings` (guard + hidden
  control).

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Role divergence (`OWNER` not in `SystemRole`, `profile.rol` vs `user.role`) | Wrong image | Single `normalizeRole`/`isOwnerRole`; treat `OWNER` like `ADMIN` at runtime. |
| Trigger/menu show different images | Inconsistent identity | Both use `resolveIdentityAvatar` from the same inputs. |
| Logo edit only hidden in UI | Non-admin can still call the service | Guard inside `persistTenantAvatar` before `updateCompanySettings`. |
| Header regression if fallback centralized wrongly | Broken avatar | Resolver returns image + initials; keep `getTenantInitials` for tenant scope. |
| `localStorage` source is per-browser | Not the real tenant identity | Out of scope; resolver isolates the source for a future backend swap. |
| Tests on role matrix missing OWNER enum | False confidence | Include `OWNER` as a runtime string in the test matrix. |
