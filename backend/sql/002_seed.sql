-- Food Donation Connect: Seed Data (Kot Kapura, Punjab: 30.5811 N, 74.8220 E)
-- Demo password for all seeded users: "demo1234" (bcrypt hash)
BEGIN;

INSERT INTO users (id, full_name, email, phone, password_hash, active_role, is_verified, rating, total_reviews)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'Boys Hostel #2 Warden', 'donor@fdc.demo', '+919876500001', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'donor', TRUE, 4.90, 42),
  ('10000000-0000-4000-8000-000000000002', 'Royal Banquet Manager', 'royal@fdc.demo', '+919876500002', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'donor', TRUE, 4.85, 31),
  ('10000000-0000-4000-8000-000000000003', 'Spice Route Chef', 'spice@fdc.demo', '+919876500003', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'donor', TRUE, 4.80, 19),
  ('10000000-0000-4000-8000-000000000004', 'Grand Sweet Shop', 'sweets@fdc.demo', '+919876500004', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'donor', TRUE, 4.95, 56),
  ('10000000-0000-4000-8000-000000000005', 'Helping Hands Coordinator', 'ngo@fdc.demo', '+919876500005', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'ngo', TRUE, 4.95, 88),
  ('10000000-0000-4000-8000-000000000006', 'Raman Singh', 'raman@fdc.demo', '+919876500006', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'volunteer', TRUE, 4.92, 64),
  ('10000000-0000-4000-8000-000000000007', 'Preet Kaur', 'preet@fdc.demo', '+919876500007', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'volunteer', TRUE, 4.89, 41),
  ('10000000-0000-4000-8000-000000000008', 'Harpreet Singh', 'harpreet@fdc.demo', '+919876500008', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'volunteer', TRUE, 4.87, 29),
  ('10000000-0000-4000-8000-000000000009', 'Aman Deep', 'aman@fdc.demo', '+919876500009', '$2b$10$0jqwWBV2VbZAgldEXuZxv.poGkZ36csn203q.mYJU3TNTVs2/q/4y', 'volunteer', TRUE, 4.80, 17)
ON CONFLICT (id) DO NOTHING;

INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, location)
VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'donor', 'Boys Hostel #2', 'FSSAI-12124001001', FALSE, 'Campus Gate 3, Faridkot Road, Kot Kapura', 'Kot Kapura', ST_SetSRID(ST_MakePoint(74.8255, 30.5835), 4326)::geography),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'donor', 'Royal Banquet Hall', 'FSSAI-12124001002', FALSE, 'Moga Road, Near Bypass, Kot Kapura', 'Kot Kapura', ST_SetSRID(ST_MakePoint(74.8190, 30.5788), 4326)::geography),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'donor', 'Spice Route Restaurant', 'FSSAI-12124001003', FALSE, 'Bathinda Road, Main Market, Kot Kapura', 'Kot Kapura', ST_SetSRID(ST_MakePoint(74.8152, 30.5822), 4326)::geography),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', 'donor', 'Grand Sweet Shop & Caterers', 'FSSAI-12124001004', FALSE, 'Jaitu Road, Fountain Chowk, Kot Kapura', 'Kot Kapura', ST_SetSRID(ST_MakePoint(74.8268, 30.5765), 4326)::geography),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000005', 'ngo', 'Helping Hands NGO', 'NGO-98421', TRUE, 'Seva Kendra Complex, Kot Kapura', 'Kot Kapura', ST_SetSRID(ST_MakePoint(74.8212, 30.5804), 4326)::geography),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000005', 'donor', 'Helping Hands Community Kitchen', 'FSSAI-12124001099', FALSE, 'Seva Kendra Complex, Kot Kapura', 'Kot Kapura', ST_SetSRID(ST_MakePoint(74.8212, 30.5804), 4326)::geography),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', 'ngo', 'Campus Care Volunteers', 'NGO-98499', TRUE, 'Campus Gate 3, Kot Kapura', 'Kot Kapura', ST_SetSRID(ST_MakePoint(74.8255, 30.5835), 4326)::geography)
ON CONFLICT (id) DO NOTHING;

INSERT INTO volunteers (id, user_id, ngo_id, is_online, current_location, last_ping)
VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000005', TRUE, ST_SetSRID(ST_MakePoint(74.8232, 30.5816), 4326)::geography, NOW()),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000005', TRUE, ST_SetSRID(ST_MakePoint(74.8205, 30.5795), 4326)::geography, NOW()),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000005', TRUE, ST_SetSRID(ST_MakePoint(74.8180, 30.5842), 4326)::geography, NOW()),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000005', FALSE, ST_SetSRID(ST_MakePoint(74.8240, 30.5770), 4326)::geography, NOW() - INTERVAL '45 minutes')
ON CONFLICT (id) DO NOTHING;

INSERT INTO food_listings (id, donor_org_id, title, meals_count, food_category, packaging_notes, pickup_address, location, prepared_at, expires_at, status)
VALUES
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Dal Makhani, Roti & Rice', 40, 'veg', 'Packed in fresh steel containers. Handover at Mess Gate.', 'Campus Gate 3, Boys Hostel #2, Kot Kapura', ST_SetSRID(ST_MakePoint(74.8255, 30.5835), 4326)::geography, NOW() - INTERVAL '25 minutes', NOW() + INTERVAL '2 hours 30 minutes', 'available'),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Vegetable Biryani & Raita', 60, 'veg', 'Sealed catering chafing trays. Back service entrance.', 'Moga Road, Royal Banquet Hall, Kot Kapura', ST_SetSRID(ST_MakePoint(74.8190, 30.5788), 4326)::geography, NOW() - INTERVAL '15 minutes', NOW() + INTERVAL '3 hours', 'available'),
  ('40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', 'Mix Veg & Chapati', 25, 'veg', 'Packed in insulated foil boxes. Ask for Chef Raj.', 'Bathinda Road, Spice Route Restaurant, Kot Kapura', ST_SetSRID(ST_MakePoint(74.8152, 30.5822), 4326)::geography, NOW() - INTERVAL '30 minutes', NOW() + INTERVAL '50 minutes', 'available'),
  ('40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', 'Aloo Gobi & Poori', 30, 'veg', 'Hygienic food-grade boxes ready at counter 2.', 'Jaitu Road, Grand Sweet Shop, Kot Kapura', ST_SetSRID(ST_MakePoint(74.8268, 30.5765), 4326)::geography, NOW() - INTERVAL '20 minutes', NOW() + INTERVAL '2 hours', 'available'),
  ('40000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', 'Rajma Chawal & Green Salad', 35, 'veg', 'Packed in 2 large thermal cambros at Mess Gate.', 'Campus Gate 3, Boys Hostel #2, Kot Kapura', ST_SetSRID(ST_MakePoint(74.8255, 30.5835), 4326)::geography, NOW() - INTERVAL '40 minutes', NOW() + INTERVAL '2 hours', 'en_route'),
  ('40000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000001', 'Paneer Butter Masala & Naan', 45, 'veg', 'Completed evening mess surplus batch.', 'Campus Gate 3, Boys Hostel #2, Kot Kapura', ST_SetSRID(ST_MakePoint(74.8255, 30.5835), 4326)::geography, NOW() - INTERVAL '1 day', NOW() - INTERVAL '21 hours', 'completed')
ON CONFLICT (id) DO NOTHING;

INSERT INTO pickups (id, order_code, listing_id, ngo_org_id, volunteer_id, handover_otp, otp_expires_at, claimed_at, picked_up_at, completed_at)
VALUES
  ('50000000-0000-4000-8000-000000000001', 'FDC-4821', '40000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000001', '4821', NOW() + INTERVAL '5 minutes', NOW() - INTERVAL '8 minutes', NULL, NULL),
  ('50000000-0000-4000-8000-000000000002', 'FDC-4710', '40000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000002', '7319', NOW() - INTERVAL '20 hours', NOW() - INTERVAL '23 hours', NOW() - INTERVAL '22 hours 30 minutes', NOW() - INTERVAL '22 hours')
ON CONFLICT (id) DO NOTHING;

INSERT INTO saved_items (id, user_id, listing_id, favorited_donor_org_id)
VALUES
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000002', NULL),
  ('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000005', NULL, '20000000-0000-4000-8000-000000000001')
ON CONFLICT (id) DO NOTHING;

COMMIT;
