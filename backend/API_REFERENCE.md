# AnnaSetu Backend API Reference

Base URL: `/api` (local default: `http://localhost:4000/api`)  
Database: PostgreSQL (`foodconserve_db`) using `pg.Pool` and pure SQL `haversine_meters()`.  
Protected routes require: `Authorization: Bearer <accessToken>`.

---

## Health

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | No | Service health check (`{ status: 'ok', service: 'food-donation-connect' }`) |

## Authentication & Users (`users`, `organizations`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | No | Register user + primary organization (`full_name`, `email`/`phone`, `password` >= 6 chars, `active_role`, `org_name`, optional `reg_or_fssai_no`, `is_80g_verified`, `address`, `city`, `lat`, `lng`) |
| `POST` | `/auth/login` | No | Authenticate via `contact` (or `email`/`phone`) + `password`; returns `user`, `organizations`, `accessToken`, `refreshToken` |
| `POST` | `/auth/refresh` | No | Issue new token pair using `refreshToken` |
| `POST` | `/auth/logout` | Yes | Confirm logout |
| `GET` | `/auth/me` | Yes | Current authenticated user + owned organizations |
| `PATCH` | `/auth/change-password` | Yes | Change password (`current_password`, `new_password` >= 6 chars) |
| `GET` | `/users/profile` | Yes | Retrieve current user profile + organizations |
| `PATCH` | `/users/profile` | Yes | Update `full_name`, `phone`, `fcm_token` |
| `PATCH` | `/users/switch-role` | Yes | Switch active role (`donor`, `ngo`, `volunteer`) and issue updated JWT |
| `PATCH` | `/users/organization` | Yes | Create/update owned `donor` or `ngo` organization profile |

## Organizations (`organizations`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/organizations` | Yes | List/search organizations; supports `org_type`, `city`, `search`, `lat`, `lng`, `radius_meters` (uses `haversine_meters()`) |
| `GET` | `/organizations/:id` | Yes | Retrieve organization details + `active_listings_count` |

## Food Listings & Discovery (`food_listings`, `organizations`, `saved_items`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/listings` | Yes | Discover listings; supports `lat`, `lng`, `radius_meters`, `veg_only`, `expiring_within_mins`, `min_meals`, `search`, `mine`, `status` |
| `POST` | `/listings` | Yes | Create surplus food listing (broadcasts `listing:new` via Socket.IO) |
| `GET` | `/listings/:id` | Yes | Retrieve single listing details |
| `PATCH` | `/listings/:id` | Yes (owner) | Update listing fields or status (`available`/`cancelled`) before claim |
| `DELETE` | `/listings/:id` | Yes (owner) | Delete un-claimed (`available`, `cancelled`, `expired`) listing |
| `POST` | `/listings/:id/claim` | Yes | Atomically claim listing (`FOR UPDATE`), create pickup with `order_code` + 4-digit OTP |

## Pickups (`pickups`, `food_listings`, `volunteers`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/pickups/my-pickups` | Yes | List pickups for current user's active role org |
| `GET` | `/pickups/:id` | Yes (party) | Retrieve pickup details (donor or NGO org only) |
| `PATCH` | `/pickups/:id/assign-volunteer` | Yes (NGO) | Assign or reassign volunteer from same NGO (`volunteer_id` or `null`) |
| `POST` | `/pickups/:id/verify-otp` | Yes (party) | Verify 4-digit OTP and mark listing `completed` |
| `POST` | `/pickups/:id/resend-otp` | Yes (party) | Regenerate 4-digit handover OTP (5 min expiry) |
| `POST` | `/pickups/:id/status` | Yes (party) | Update status to `en_route` or `arrived` |
| `POST` | `/pickups/:id/simulate-move` | Yes (party) | Step volunteer coordinates toward listing (demo tracking) |

## Volunteers (`volunteers`, `users`, `pickups`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/volunteers` | Yes | List volunteers belonging to current user's NGO org |
| `POST` | `/volunteers` | Yes | Register volunteer (`full_name` + `phone` or `email`) under NGO org |
| `PATCH` | `/volunteers/:id/status` | Yes (NGO) | Toggle volunteer `is_online` status |
| `PATCH` | `/volunteers/:id/location` | Yes (NGO) | Update volunteer GPS `lat`/`lng` |
| `GET` | `/volunteers/:id/pickups` | Yes (NGO) | Retrieve pickups assigned to volunteer |

## Saved Items (`saved_items`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/saved` | Yes | Retrieve `bookmarked_listings` and `favorite_donors` |
| `POST` | `/saved/toggle` | Yes | Toggle bookmark (`listing_id`) or favorite donor (`favorited_donor_org_id`) |

## Impact & Dashboard (`food_listings`, `pickups`, `volunteers`, `organizations`, `users`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/impact/summary` | Yes | Role-specific metrics (`meals_rescued`, `pickups_completed`, `co2_saved_kg`, `active_listings`, `total_meals_donated`, `rating`) |
| `GET` | `/impact/dashboard` | Yes | Live PostgreSQL aggregate dashboard stats (`total_users`, `total_organizations`, `total_ngos`, `total_donors`, `total_listings`, `available_listings`, `pending_pickups`, `completed_pickups`, `active_volunteers`, `total_meals_rescued`, `co2_saved_kg`) |

## Error Handling & Security

- Password hashes are **never** returned in any API response.
- UUID path parameters are validated (`400` on invalid UUID format).
- Unauthorized requests return `401`; cross-organization modifications return `403` or `404`.
- Unique constraint conflicts return `409`; unknown `/api/*` paths return JSON `404`.
- All queries are parameterized against SQL injection.
