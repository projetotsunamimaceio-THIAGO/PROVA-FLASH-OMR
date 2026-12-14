# Security Specification — Prova Flash OMR (Shared Workspace)

## 1. Data Invariants
1. **Master Gate Membership**: Every subcollection under `/workspaces/{workspaceId}/...` requires `request.auth != null` (Anonymous Auth) AND membership verified via `exists(/databases/$(database)/documents/workspaces/$(workspaceId)/members/$(request.auth.uid))`.
2. **Self-Owned Member Record**: A session may only create its own `/members/{memberId}` document where `memberId == request.auth.uid` and `incoming().uid == request.auth.uid`.
3. **Referential Integrity**:
   - A `StudentClass` and a `Professor` cannot exist without an existing `School` in the same workspace.
   - An `Exam` cannot exist without an existing `School` and `StudentClass` in the same workspace.
   - An `ExamResult` cannot exist without an existing `Exam` in the same workspace.
4. **Immutable Fields & Timestamps**: `id`, `workspaceId`, and `createdAt` cannot change after creation; `createdAt == request.time` on creation and `updatedAt == request.time` on every write.
5. **Strict Key & Size Limits**: Every string and array enforces explicit `.size()` bounds and `keys().hasAll(...)` / `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` guards to prevent ghost fields and resource exhaustion.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/workspaces/prova_flash_principal/schools/esc-1` with `auth == null`.
2. **Non-Member Read**: Signed-in user without a `/members/{uid}` entry attempting `get` or `list` on `/schools`.
3. **Member Spoofing**: User A attempting to create `/workspaces/prova_flash_principal/members/other_uid`.
4. **Workspace Mismatch on Create**: Creating `/schools/esc-1` with `workspaceId` differing from the path `{workspaceId}`.
5. **Ghost Field Injection (Shadow Update)**: Updating `/schools/esc-1` with `{ name: "Escola", isVerified: true, updatedAt: serverTimestamp() }`.
6. **Orphan Class Creation**: Creating `/classes/tur-orphan` pointing to a non-existent `schoolId: "esc-missing"`.
7. **Orphan Result Creation**: Creating `/results/res-orphan` pointing to a non-existent `examId: "PRV-NOPE"`.
8. **Invalid Document ID Poisoning**: Creating `/schools/invalid..id/with/slashes` or a 200-char ID.
9. **Client-Spoofed Timestamp**: Creating `/exams/PRV-1` with a past client-chosen `createdAt`.
10. **Immutable Field Mutation**: Updating `/exams/PRV-1` to change `workspaceId` or `createdAt`.
11. **Oversized Array / String DoS**: Creating `/classes/tur-1` with `students.size() > 100` or `name.size() > 100`.
12. **Member Enumeration**: Non-admin attempting `list` on `/workspaces/{workspaceId}/members`.
