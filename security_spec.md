# EREN AI Firestore Security Specification

## 1. Data Invariants
- Every `UserProfile` at `/users/{userId}` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`.
- Every `WorkspaceDocument` at `/documents/{docId}` has an immutable `ownerId` equal to `request.auth.uid`, immutable `originalContent`, and server-validated `createdAt`/`updatedAt` timestamps (`request.time`).
- Every `DocumentVersion` at `/documents/{docId}/versions/{versionId}` must belong to a parent document in `/documents/{docId}` whose `ownerId == request.auth.uid`, and versions are immutable once created (`allow update: if false`).
- Every `QuizAttempt` at `/documents/{docId}/quizzes/{quizId}` must belong to a parent document in `/documents/{docId}` whose `ownerId == request.auth.uid`, and quiz attempts are immutable once recorded (`allow update: if false`).
- All string fields enforce explicit `.size()` boundaries; all arrays (`tags`) are bounded (`<= 10`) and element-checked; no shadow/unknown keys are allowed (`hasOnly()`).

## 2. Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Unauthenticated client reading `/documents/{docId}`.
2. **Unverified email write**: Authenticated user with `email_verified: false` creating `/documents/{docId}`.
3. **Identity spoofing on create**: Authenticated user A creating `/documents/{docId}` with `ownerId: "userB"`.
4. **Shadow field injection**: Creating `/documents/{docId}` with an extra field `isAdmin: true`.
5. **Owner mutation on update**: Updating `/documents/{docId}` to change `ownerId` from user A to user B.
6. **Original content tampering**: Updating `/documents/{docId}` to overwrite `originalContent`.
7. **Timestamp spoofing**: Creating `/documents/{docId}` with a client-forged `createdAt` not equal to `request.time`.
8. **ID poisoning**: Creating `/documents/{docId}` where `docId` is `"invalid id with spaces"` or > 128 chars.
9. **Blanket list scraping**: Querying `/documents` without `where('ownerId', '==', request.auth.uid)`.
10. **Subcollection cross-tenant read**: User B reading `/documents/{docIdOfUserA}/versions/{versionId}`.
11. **Type/size poisoning**: Updating `title` to a boolean or a 5,000-character string.
12. **Unbounded array flooding**: Updating `tags` on `/documents/{docId}` with 25 tags (> 10 limit) or non-string first element.
