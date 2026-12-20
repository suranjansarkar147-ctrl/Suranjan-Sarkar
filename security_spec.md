# NEXORA Firestore Security Specification

## 1. Data Invariants
1. **Strict PII Isolation**: Customer profiles (`users/{userId}`), saved addresses (`addresses/{addressId}`), carts (`carts/{cartId}`), wishlists (`wishlists/{wishlistId}`), and notifications (`notifications/{notificationId}`) are readable and writable only by the owning authenticated user (`resource.data.userId == request.auth.uid`) or a verified admin.
2. **Manual UPI Payment Integrity**: On `payments/{paymentId}` creation, customers MUST NOT set `status` to `'verified'` or `'refunded'`. Manual UPI QR submissions are locked to `'pending_verification'` until verified by an admin.
3. **Immutable Ownership & Timestamps**: `userId` and `createdAt` fields cannot be altered after creation.
4. **Role Escalation Guard**: Customers cannot self-assign `role: 'admin'` on `users/{userId}` creation or update. Admin access requires either an entry in `admins/{request.auth.uid}` or a verified owner email (`request.auth.token.email_verified == true && request.auth.token.email == 'suranjansarkar147@gmail.com'`).
5. **Query-Level Enforcement**: All `allow list` rules on user-owned collections explicitly evaluate `resource.data.userId == request.auth.uid` or `isAdmin()`. No blanket `isSignedIn()` reads exist.

## 2. Adversarial Payload Matrix ("Dirty Dozen")
1. **Self-assigned Admin**: `POST /users/{uid}` with `{ role: "admin" }` -> DENIED
2. **Spoofed Unverified Email**: Admin check with `email_verified: false` -> DENIED
3. **Fake Manual UPI Verified**: `POST /payments/{id}` with `{ method: "manual_upi_qr", status: "verified" }` -> DENIED
4. **Cross-User Order Read**: `GET /orders/{otherOrderId}` -> DENIED
5. **Cross-User Address List**: `LIST /addresses` without matching `userId` -> DENIED
6. **ID Poisoning**: Document ID > 128 chars or containing invalid chars -> DENIED
7. **Shadow Field Injection**: Extra key `isVip: true` in `addresses` or `reviews` -> DENIED
8. **Negative Order Total**: `totalAmount: -100` -> DENIED
9. **Rating Out of Bounds**: `rating: 9` in `reviews` -> DENIED
10. **Unauthorized Product Write**: Customer writing `products/{id}` -> DENIED
11. **Unauthorized GST/UPI Tampering**: Customer updating `settings/store` -> DENIED
12. **Terminal State Override**: Customer mutating an order status from `delivered` back to `placed` -> DENIED
