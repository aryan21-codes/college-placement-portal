-- Enforce at most one PENDING profile change request per student and field at DB level
CREATE UNIQUE INDEX "ProfileChangeRequest_one_pending_per_student_field_idx"
ON "ProfileChangeRequest"("studentId", "fieldName")
WHERE "status" = 'PENDING';
