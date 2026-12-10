INSERT INTO schools (slug, name, short_name, city, campus_name, theme, campus_location, default_map_zoom, timezone, warn_radius_km)
VALUES (
  'uiuc',
  'University of Illinois Urbana-Champaign',
  'UIUC',
  'Urbana-Champaign, IL',
  'the Quad',
  '{"primary":"#13294B","primaryDeep":"#0B1A33","onPrimary":"#FFFFFF","secondary":"#FF5F05","onSecondary":"#13294B","highlight":"#FF5F05","onHighlight":"#13294B","tint":"#EEF1F6","link":"#1D58A7"}'::jsonb,
  'SRID=4326;POINT(-88.2272 40.1075)'::geography,
  13,
  'America/Chicago',
  25
)
ON CONFLICT (slug) DO NOTHING;
