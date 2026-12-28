# Security Specification — KasKeluarga Firestore Rules

## 1. Data Invariants
1. **Master Gate**: Every household subcollection (`profiles`, `categories`, `transactions`, `notifications`, `settings`) is readable and writable only by authenticated, email-verified users who exist in `/households/{householdId}/members/{request.auth.uid}`.
2. **Equal Family Access**: Once a user is a verified member of a household, they share equal access to view, create, edit, and delete household profiles, categories, transactions, notifications, and settings.
3. **Immutable Ownership & Identifiers**: `id`, `householdId`, `ownerUid`, `authorUid`, `createdByUid`, and `createdAt` cannot be modified after creation.
4. **Strict Timestamps**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **PII Isolation**: Emails exist ONLY in `/households/{householdId}/invites/{inviteCode}`. Reads of an invite document are strictly restricted to household members or the exact verified Google email listed on the invite.
6. **Zero Shadow Fields**: Every `create` uses `hasAll(...) && hasOnly(...)` and every `update` uses `diff(existing()).affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.
7. **User Household Link Isolation**: `/userHouseholds/{userId}` can only be read/written by `request.auth.uid == userId`, and the linked `householdId` must have the user as a member on write.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-household read**: User A attempts `get` on `/households/householdB/transactions/tx1` where User A is not a member of `householdB`.
2. **Unverified email write**: Signed-in user with `email_verified: false` attempts `create` on `/households/hid/transactions/tx1`.
3. **Identity spoofing on create**: Member sets `authorUid: "someoneElseUid"` when creating a transaction.
4. **Shadow field injection**: Member adds `{ isAdmin: true }` while creating or updating a transaction or category.
5. **Negative/zero amount poisoning**: Member creates a transaction with `amount: -50000` or `amount: 0`.
6. **Oversized string poisoning**: Member creates a transaction with `note` of 5,000 characters or `id` of 200 characters.
7. **Self-join without invite**: Non-member attempts `create` on `/households/hid/members/{theirUid}` with `inviteCode: ""` or fake code.
8. **Email spoofing on invite join**: User with email `attacker@example.com` tries to read/redeem invite created for `istri@example.com`.
9. **Immutable field mutation**: Member tries to update `createdAt` or `authorUid` or `householdId` on an existing transaction.
10. **Client-forged timestamp**: Member creates a transaction with `createdAt` set to a fake past timestamp instead of `serverTimestamp()`.
11. **PII leak via invites list**: Non-member attempts `list` on `/households/hid/invites`.
12. **Blanket userHouseholds read**: User A attempts `list` or `get` on `/userHouseholds/userB`.
