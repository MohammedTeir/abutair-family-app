-- LOCAL DEVELOPMENT ONLY. Fake demo data so the app has something to show on a developer machine.
-- Never run against production (`npm run db:seed:local` targets the local D1 only).
INSERT OR IGNORE INTO branches (id, name) VALUES ('demo-b1', 'فرع تجريبي ١'), ('demo-b2', 'فرع تجريبي ٢');
INSERT OR IGNORE INTO persons (id, full_name, gender, birth_date, vital_status, death_date) VALUES ('demo-f1', 'اسم تجريبي (أب)', 'm', '1980-01-01', 'martyr', '2024-05-01');
INSERT OR IGNORE INTO persons (id, full_name, gender, birth_date, is_family_member) VALUES ('demo-w1', 'اسم تجريبي (زوجة ١)', 'f', '1984-01-01', 0), ('demo-w2', 'اسم تجريبي (زوجة ٢)', 'f', '1990-01-01', 0);
INSERT OR IGNORE INTO persons (id, full_name, gender, birth_date, father_id, mother_id) VALUES ('demo-c1', 'اسم تجريبي (ابن)', 'm', '2015-01-01', 'demo-f1', 'demo-w1'), ('demo-c2', 'اسم تجريبي (ابنة)', 'f', '2018-06-01', 'demo-f1', 'demo-w2');
INSERT OR IGNORE INTO households (id, branch_id, head_person_id) VALUES ('demo-h1', 'demo-b1', 'demo-f1');
INSERT OR IGNORE INTO houses (id, household_id, mother_person_id) VALUES ('demo-ho1', 'demo-h1', 'demo-w1'), ('demo-ho2', 'demo-h1', 'demo-w2');
INSERT OR IGNORE INTO household_members (person_id, household_id, house_id, relation) VALUES ('demo-f1','demo-h1',NULL,'head'), ('demo-w1','demo-h1','demo-ho1','wife'), ('demo-w2','demo-h1','demo-ho2','wife'), ('demo-c1','demo-h1','demo-ho1','child'), ('demo-c2','demo-h1','demo-ho2','child');
INSERT OR IGNORE INTO marriages (id, husband_id, wife_id, status) VALUES ('demo-m1','demo-f1','demo-w1','widowed'), ('demo-m2','demo-f1','demo-w2','widowed');
-- Make the first developer phone an admin after registering it once in the app (no SMS; that session stays open):
-- npx wrangler d1 execute abutair --local --command "UPDATE users SET role='high_committee', status='active' WHERE phone='+970590000000'"
-- To log in again on another device (admins never log in by questions, DESIGN D42), allow a new device locally:
-- npx wrangler d1 execute abutair --local --command "INSERT INTO device_grants (id, user_id, created_by, expires_at) SELECT lower(hex(randomblob(16))), id, 'dev', '2999-01-01T00:00:00Z' FROM users WHERE phone='+970590000000'"
-- Family features (local demo only): an achievement, a living status, and an anniversary that falls today.
UPDATE persons SET quran_hafiz = 1, tawjihi_year = 2033, tawjihi_avg_x10 = 951 WHERE id = 'demo-c1';
INSERT OR IGNORE INTO persons (id, full_name, gender, vital_status, death_date, father_id) VALUES ('demo-d1', 'اسم تجريبي (متوفى)', 'm', 'deceased', date('now', '-3 years'), NULL);
INSERT OR IGNORE INTO household_status (household_id, governorate, area, status, needs, note) VALUES ('demo-h1', 'middle', 'منطقة تجريبية', 'tent', '["water","food"]', NULL);
-- Aid, profile and health (local demo only). Phone numbers are fake.
INSERT OR IGNORE INTO household_profile (household_id, phone_primary, origin_area, war_damage, priority, admin_notes) VALUES ('demo-h1', '0590000001', 'منطقة تجريبية أصلية', 'total', 2, 'ملاحظة تجريبية');
INSERT OR IGNORE INTO person_health (person_id, chronic_illness, needs_review) VALUES ('demo-c1', 'وصف تجريبي', 1);
INSERT OR IGNORE INTO aid_campaigns (id, title, kind, date, place, branch_id, notes) VALUES ('demo-camp1', 'حملة تجريبية', 'food', date('now', '+7 days'), 'مكان تجريبي', NULL, 'ملاحظة تجريبية للأسر');
INSERT OR IGNORE INTO aid_recipients (campaign_id, household_id) VALUES ('demo-camp1', 'demo-h1');
INSERT OR IGNORE INTO aid_requests (id, household_id, requested_by, type, description) VALUES ('demo-ar1', 'demo-h1', 'demo', 'medical', 'نص طلب تجريبي محلي للاختبار فقط');
