INSERT INTO school_email_domains (domain, school_id)
SELECT d.domain, s.id
FROM (VALUES
  ('uw-madison', 'wisc.edu'),
  ('umich', 'umich.edu'),
  ('ucla', 'ucla.edu'),
  ('ucla', 'g.ucla.edu'),
  ('sdsu', 'sdsu.edu'),
  ('uiuc', 'illinois.edu')
) AS d (slug, domain)
JOIN schools s ON s.slug = d.slug
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE users SET school_email_exempt = true;
