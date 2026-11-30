# EARS Specification: FE-IDENTITY: El avatar del usuario debe ser el logo del tenant para owners y el avatar de perfil para el resto

- **Ticket**: .agents/tickets/backlog/TICK-070-forge-front-fe-identity-el-avatar-del-usuario-debe-ser-el-lo.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-11-30
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

The identity-avatar rule is undocumented and implemented inconsistently. Verified evidence:

- `src/components/layout/shared/UserDropdown.tsx` uses `tenantAvatarUrl` for the top-right trigger for
  **all** roles (line ~160), but the dropdown menu header uses `profile?.avatarUrl` for all (line ~192),
  so the same user sees two different images.
- `src/views/profile/UserProfileView.tsx` shows the tenant logo for everyone in the profile card and
  does not show the personal avatar; the logo upload/remove controls are visible to any authenticated
  user. `isProfileAdmin` (`profile?.rol === 'ADMIN'`, line ~245) is used only for the role chip colour.
- `src/views/settings/tabs/UsersManagementTab.tsx` renders each listed user's `avatarUrl` — this is a
  directory of other users and must keep the individual avatar.
- `tenantAvatarUrl` is component-local state sourced from `settingsService.getCompanySettings().logoUrl`
  and persisted to `localStorage` (`settingsService.updateCompanySettings`, key `company.profile`) —
  per-browser, not a real tenant source (legacy surface noted in TICK-014/ADR-006).
- Roles are normalized inconsistently: `UserDropdown` uses
  `profile.rol || user.role || user.roles[0]` and accepts `ADMIN`/`OWNER`, while `UserProfileView`
  compares only `profile?.rol === 'ADMIN'`. `SystemRole` is `ADMIN | VENTAS | COMPRAS | ALMACEN |
  CAJERO_POS | UNASSIGNED` (no `OWNER` value).

Goal: centralize the visual-identity rule in a single resolver, apply it to every surface that
represents the authenticated user, and restrict tenant-logo editing to `ADMIN`/`OWNER`.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The system SHALL resolve the authenticated user's visual identity through a single
  helper (e.g. `resolveIdentityAvatar`) and SHALL NOT decide the image per surface.
- **REQ-U-002** The system SHALL apply the canonical rule: normalized role `ADMIN`/`OWNER` → tenant
  logo; any other role → the user's personal `avatarUrl`.
- **REQ-U-003** The system SHALL apply an explicit fallback chain without crossing identities:
  owner with no tenant logo → tenant initials (`getTenantInitials`); non-owner with no avatar → user
  initials; a non-owner SHALL NOT fall back to the tenant logo, and an owner SHALL NOT fall back to the
  personal avatar.
- **REQ-U-004** The system SHALL centralize role normalization (uppercase, from `profile.rol` then
  `user.role`/`user.roles[0]`, default `UNASSIGNED`) so every surface derives the same role.
- **REQ-U-005** The system SHALL apply the resolver to the top-right trigger and the dropdown menu
  header of `UserDropdown`, and to the profile card of `UserProfileView`, so they render the same
  image for the same role.
- **REQ-U-006** The system SHALL keep the per-row individual `avatarUrl` in `UsersManagementTab`
  (directory of other users) and SHALL document this exception in the code.
- **REQ-U-007** The system SHALL restrict tenant-logo editing (upload/remove) to `ADMIN`/`OWNER`,
  both by hiding/disabling the controls and by guarding the `updateCompanySettings` call.

### Event-driven (When)

- **REQ-E-001** WHEN an `ADMIN`/`OWNER` user is authenticated, the system SHALL render the tenant logo
  in the trigger, the menu header and `Mi Perfil`.
- **REQ-E-002** WHEN a non-admin user is authenticated, the system SHALL render their personal avatar
  in the trigger, the menu header and `Mi Perfil`.
- **REQ-E-003** WHEN the chosen image is missing, the system SHALL render the corresponding initials
  of the correct scope (tenant for owners, user for non-owners).
- **REQ-E-004** WHEN the tenant logo changes (via `TENANT_AVATAR_UPDATED_EVENT`), the system SHALL
  refresh every subscribed surface without a page reload.

### State-driven (While)

- **REQ-S-001** WHILE normalizing the role, the system SHALL use the normalized uppercase role shared
  by all surfaces.
- **REQ-S-002** WHILE a logo edit is attempted, the system SHALL allow `updateCompanySettings` only
  when the normalized role is `ADMIN`/`OWNER`.

### Unwanted (If / Then)

- **REQ-N-001** IF a non-admin user attempts to upload or remove the tenant logo, THEN the system SHALL
  block the action (hidden/disabled control and guarded write).
- **REQ-N-002** IF a non-admin user has no avatar, THEN the system SHALL render user initials and SHALL
  NOT render the tenant logo.
- **REQ-N-003** IF an owner has no tenant logo, THEN the system SHALL render tenant initials and SHALL
  NOT render the personal avatar.

### Optional (Where)

- **REQ-O-001** WHERE effective `iam:settings:manage` permission is available in the session, the
  system SHALL use it as an additional source for the edit restriction.

## Acceptance criteria

- **AC-001** GIVEN an authenticated `ADMIN`/`OWNER`, WHEN the header/trigger, menu and `Mi Perfil`
  render, THEN they all show the tenant logo (or tenant initials when no logo exists).
- **AC-002** GIVEN an authenticated non-admin user, WHEN those surfaces render, THEN they all show the
  personal avatar (or user initials when no avatar exists).
- **AC-003** GIVEN a non-admin user, WHEN they view `Mi Perfil`, THEN the tenant-logo upload/remove
  controls are not available and `updateCompanySettings` is not called.
- **AC-004** GIVEN the identity resolver unit tests, WHEN run, THEN the role matrix (`ADMIN`, `OWNER`,
  `VENTAS`, `COMPRAS`, `ALMACEN`, `CAJERO_POS`, `UNASSIGNED`) and fallbacks (no logo, no avatar, both
  empty, unknown role) pass.
- **AC-005** GIVEN the `UsersManagementTab`, WHEN rendering the directory, THEN each listed user keeps
  their individual `avatarUrl` (exception documented).
- **AC-006** GIVEN the resolver is centralized, WHEN a new surface needs the identity image, THEN it
  uses the resolver instead of deciding the image locally.

## Out of scope

- Moving tenant-logo persistence from `localStorage` to the backend tenant config — a separate
  provider-side ticket (this ticket implements the rule with current sources and leaves the resolver
  ready to swap the source).
- Backend or GraphQL contract changes.
- Changes to the RBAC directory semantics in `UsersManagementTab` beyond keeping per-row avatars.

## Assumptions

- The backend role arrives in `profile.rol`/`user.role`/`user.roles` and may include `OWNER`; the
  resolver normalizes it to uppercase and treats `OWNER` like `ADMIN`.
- `getTenantInitials` and `TENANT_AVATAR_UPDATED_EVENT` in `src/utils/tenantAvatar.ts` remain the
  source of tenant initials and the logo-refresh signal.
- `settingsService.getCompanySettings().logoUrl` and `updateCompanySettings` remain the current
  (legacy) logo source; the resolver is designed to accept a future backend-backed URL.

## Open questions

- Is `iam:settings:manage` exposed in the client session (e.g. via `myPermissions`), or must the edit
  restriction rely only on the normalized role for now?
- Should the `SystemRole` type gain an explicit `OWNER` value, or keep treating `OWNER` as an
  out-of-enum role string normalized at runtime?
