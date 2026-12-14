-- One-off: renumber every record from 01, oldest first, after the 20261214120000 migration. All data
-- stays; only the printed numbers change. Runs in one transaction and prints the result to check.
--
--   1. Take a backup.  2. Delete the wrong entries in the app first, so they leave no gap.
--   3. docker exec -i mhf-db-1 psql -U mhf -d mhf -v ON_ERROR_STOP=1 -1 -f - < scripts/renumber.sql
--
-- Cases keep their present order and no longer restart each year. Vouchers, receipts and expenses
-- restart each year. Drafts stay unnumbered. Deleted records step aside as "DELETED/<old number>".
-- The old and new numbers are kept in one activity-log entry (numbers only, no names).

LOCK TABLE "Application", "Payment", "Donation", "Expense", "Donor", "Person", "Counter" IN EXCLUSIVE MODE;

CREATE FUNCTION pg_temp.two(n bigint) RETURNS text LANGUAGE sql AS $$ SELECT CASE WHEN n < 100 THEN lpad(n::text, 2, '0') ELSE n::text END $$;

CREATE TEMP TABLE renum ON COMMIT DROP AS
SELECT 'Application' AS kind, id, "caseNo" AS old, "fiscalYear" AS fy, row_number() OVER (ORDER BY "fiscalYear", serial, "createdAt") AS n
  FROM "Application" WHERE serial > 0 AND "deletedAt" IS NULL
UNION ALL
SELECT 'Payment', id, "voucherNo", split_part("voucherNo", '/', 2), row_number() OVER (PARTITION BY split_part("voucherNo", '/', 2) ORDER BY split_part("voucherNo", '/', 3)::int)
  FROM "Payment" WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'Donation', id, "receiptNo", split_part("receiptNo", '/', 2), row_number() OVER (PARTITION BY split_part("receiptNo", '/', 2) ORDER BY split_part("receiptNo", '/', 3)::int)
  FROM "Donation" WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'Expense', id, "voucherNo", split_part("voucherNo", '/', 2), row_number() OVER (PARTITION BY split_part("voucherNo", '/', 2) ORDER BY split_part("voucherNo", '/', 3)::int)
  FROM "Expense" WHERE "deletedAt" IS NULL
UNION ALL
SELECT 'Donor', id, "donorCode", NULL, row_number() OVER (ORDER BY split_part("donorCode", '-', 2)::int)
  FROM "Donor" WHERE "deletedAt" IS NULL;

ALTER TABLE renum ADD COLUMN new text;
UPDATE renum SET new = CASE kind
  WHEN 'Application' THEN 'MHF/' || fy || '/' WHEN 'Payment' THEN 'V/' || fy || '/' WHEN 'Donation' THEN 'R/' || fy || '/'
  WHEN 'Expense' THEN 'E/' || fy || '/' ELSE 'D-' END || pg_temp.two(n);

-- Step aside first, because old and new numbers can overlap and every number is unique.
UPDATE "Application" SET "caseNo" = CASE WHEN "deletedAt" IS NULL THEN '~' || id ELSE 'DELETED/' || "caseNo" END, serial = CASE WHEN "deletedAt" IS NULL THEN serial ELSE -serial END
  WHERE serial > 0;
UPDATE "Payment" SET "voucherNo" = CASE WHEN "deletedAt" IS NULL THEN '~' || id ELSE 'DELETED/' || "voucherNo" END WHERE "voucherNo" NOT LIKE 'DELETED/%';
UPDATE "Donation" SET "receiptNo" = CASE WHEN "deletedAt" IS NULL THEN '~' || id ELSE 'DELETED/' || "receiptNo" END WHERE "receiptNo" NOT LIKE 'DELETED/%';
UPDATE "Expense" SET "voucherNo" = CASE WHEN "deletedAt" IS NULL THEN '~' || id ELSE 'DELETED/' || "voucherNo" END WHERE "voucherNo" NOT LIKE 'DELETED/%';
UPDATE "Donor" SET "donorCode" = CASE WHEN "deletedAt" IS NULL THEN '~' || id ELSE 'DELETED/' || "donorCode" END WHERE "donorCode" NOT LIKE 'DELETED/%';

UPDATE "Application" t SET "caseNo" = r.new, serial = r.n FROM renum r WHERE r.kind = 'Application' AND r.id = t.id;
UPDATE "Payment" t SET "voucherNo" = r.new FROM renum r WHERE r.kind = 'Payment' AND r.id = t.id;
UPDATE "Donation" t SET "receiptNo" = r.new FROM renum r WHERE r.kind = 'Donation' AND r.id = t.id;
UPDATE "Expense" t SET "voucherNo" = r.new FROM renum r WHERE r.kind = 'Expense' AND r.id = t.id;
UPDATE "Donor" t SET "donorCode" = r.new FROM renum r WHERE r.kind = 'Donor' AND r.id = t.id;
-- A reversal's remark names the voucher it reverses.
UPDATE "Payment" t SET remark = replace(t.remark, r.old, r.new) FROM renum r WHERE r.kind = 'Payment' AND r.id = t."reversalOfId" AND t.remark IS NOT NULL;

-- People take the number of their latest application: P- if they are its patient, else A-. N- if on none (syncPersonCodes).
INSERT INTO renum (kind, id, old, n, new)
SELECT 'Person', p.id, p."personCode", p.n, CASE WHEN p.pat >= p.app AND p.pat > 0 THEN 'P-' || pg_temp.two(p.pat) WHEN p.app > 0 THEN 'A-' || pg_temp.two(p.app) ELSE 'N-' || pg_temp.two(p.n) END
FROM (
  SELECT q.*, row_number() OVER (PARTITION BY GREATEST(q.pat, q.app) > 0 ORDER BY q."createdAt", q.id) AS n FROM (
    SELECT pe.id, pe."personCode", pe."createdAt",
      COALESCE((SELECT max(serial) FROM "Application" a WHERE a."patientId" = pe.id AND a."deletedAt" IS NULL), 0) AS pat,
      COALESCE((SELECT max(serial) FROM "Application" a WHERE a."applicantId" = pe.id AND a."deletedAt" IS NULL), 0) AS app
    FROM "Person" pe WHERE pe."deletedAt" IS NULL
  ) q
) p;
UPDATE "Person" SET "personCode" = CASE WHEN "deletedAt" IS NULL THEN '~' || id ELSE 'DELETED/' || "personCode" END WHERE "personCode" NOT LIKE 'DELETED/%';
UPDATE "Person" t SET "personCode" = r.new FROM renum r WHERE r.kind = 'Person' AND r.id = t.id;

-- The next new record carries on from here.
DELETE FROM "Counter" WHERE id IN ('case', 'person', 'donor') OR id ~ '^(case|voucher|receipt|expense):';
INSERT INTO "Counter" (id, value)
SELECT CASE kind WHEN 'Application' THEN 'case' WHEN 'Donor' THEN 'donor' WHEN 'Payment' THEN 'voucher:' || fy WHEN 'Donation' THEN 'receipt:' || fy ELSE 'expense:' || fy END, max(n)
  FROM renum WHERE kind <> 'Person' GROUP BY 1
UNION ALL SELECT 'person', max(n) FROM renum WHERE kind = 'Person' AND new LIKE 'N-%' HAVING count(*) > 0;

INSERT INTO "AuditLog" (id, action, entity, "entityId", summary, after)
SELECT 'renumber-' || to_char(now(), 'YYYYMMDDHH24MISS'), 'SETTING_CHANGE', 'Setting', 'numbering',
  'Renumbered all records from 01, oldest first', (SELECT jsonb_object_agg(kind, pairs) FROM (SELECT kind, jsonb_object_agg(old, new) AS pairs FROM renum GROUP BY kind) k)
WHERE EXISTS (SELECT 1 FROM renum);

SELECT kind, fy, count(*) AS records, min(new COLLATE "numeric_text") AS first, max(new COLLATE "numeric_text") AS last FROM renum GROUP BY kind, fy ORDER BY kind, fy;
SELECT * FROM "Counter" ORDER BY id;
