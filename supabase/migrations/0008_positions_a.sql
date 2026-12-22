-- STEP 11a: two new official positions. Run this ALONE first, then run 11b.
alter type cwems.app_role add value if not exists 'media';
alter type cwems.app_role add value if not exists 'community_mobilizer';
