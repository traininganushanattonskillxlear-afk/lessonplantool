# Security Specification — NATTON SkillX Junior

## 1. Core Data Invariants
1. **Role Integrity**: Only the bootstrapped Super Admin (`traininganushanattonskillxlear@gmail.com` with `email_verified == true`) or an existing Admin can assign or elevate `role` to `teacher`, `admin`, or `super_admin`. Standard self-signup is locked to `role == 'student'`.
2. **PII Isolation**: Student emails and account profiles in `/users/{userId}` are readable only by the profile owner or Admin/Super Admin. Students cannot list or inspect other users.
3. **Answer Key Isolation**: `/answer_keys/{lessonId}` is completely unreadable and unwritable by students. Only verified staff (`teacher`, `admin`, `super_admin`) can access answer keys.
4. **Draft Content Isolation**: Students can only read and list `/lessons` whose `status == 'published'`, and paired assets (`/ppt_content`, `/video_content`, `/assignments`) whose `status == 'published'`.
5. **Cross-Device Progress Ownership**: `/student_progress/{progressId}` documents are strictly scoped to `studentId == request.auth.uid` for reads/writes by students, with staff read-only visibility for reporting.
6. **Immutable Audit Logs**: `/audit_logs/{logId}` is append-only by staff and strictly readable only by admins; updates and deletes are unconditionally denied.
7. **Timestamp & Payload Integrity**: Every mutation enforces strict key allowlists, string/array size limits, ID regex guards (`^[a-zA-Z0-9_-]+$`), and server timestamps (`request.time`).

## 2. Adversarial Test Matrix ("Dirty Dozen")
1. Student self-assigning `role: "super_admin"` on `/users/{uid}` create -> DENIED.
2. Student updating own `/users/{uid}` to change `role` to `"admin"` -> DENIED.
3. Unverified email spoofing the Super Admin email -> DENIED (`email_verified == true` required).
4. Student reading another student's `/users/{otherUid}` profile -> DENIED.
5. Student reading `/answer_keys/{lessonId}` -> DENIED.
6. Student listing `/lessons` without `status == 'published'` filter -> DENIED.
7. Student reading a draft `/lessons/{draftId}` directly -> DENIED.
8. Student writing to `/lessons`, `/classes`, `/subjects`, `/chapters`, or `/syllabi` -> DENIED.
9. Student creating or reading another student's `/student_progress/{otherId}` -> DENIED.
10. Attacker injecting a shadow field (`isVerified: true`) into `/student_progress/{id}` -> DENIED (`hasOnly`).
11. Attacker passing a 200-char ID or invalid characters into a document ID -> DENIED (`isValidId`).
12. Teacher attempting to update or delete an `/audit_logs/{logId}` entry -> DENIED (append-only).
