# Firestore Security Specification (`Damn It`)

## 1. Data Invariants
1. Every document in `/users/{userId}` MUST have `ownerId == request.auth.uid`, `userId == request.auth.uid`, valid ID format (`^[a-zA-Z0-9_\-]+$`), verified email (`request.auth.token.email_verified == true`), and server-enforced timestamps (`createdAt == request.time`, `updatedAt == request.time`).
2. Every document in `/users/{userId}/accounts/{accountId}` MUST satisfy the Master Gate: `/users/{userId}` MUST exist and belong to `request.auth.uid`, `ownerId == request.auth.uid`, `discordId` is a numeric snowflake (10–32 digits), and `encryptedToken` is bounded (`<= 2048` chars).
3. No unauthenticated access, no blanket `allow list`, and no shadow/ghost fields are permitted anywhere (`hasOnly(...)` + default deny catch-all).

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. Unauthenticated read on `/users/userA`.
2. Verified `userB` attempting to read or write `/users/userA`.
3. Unverified email user (`email_verified: false`) creating `/users/userA`.
4. Shadow/ghost field injection (`isAdmin: true`) during `/users/userA` create.
5. Client-forged `createdAt` or `updatedAt` timestamp mismatching `request.time`.
6. Modifying immutable `ownerId` or `createdAt` during `/users/userA` update.
7. Oversized `displayName` (>100 chars) or `presenceActivities` (>5 items) DoW payload.
8. Orphaned write to `/users/userA/accounts/acc1` when `/users/userA` parent does not exist.
9. `userB` listing `/users/userA/accounts` (`allow list` must reject).
10. Invalid `accountId` containing non-alphanumeric injection characters (`../admin`).
11. Invalid `discordId` (`not-a-snowflake`) in `SavedDiscordAccount`.
12. Ghost field or oversized `encryptedToken` (>2048 chars) in `SavedDiscordAccount` update.
