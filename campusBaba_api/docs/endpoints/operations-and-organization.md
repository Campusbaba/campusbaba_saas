# Operations (Transport, Hostel, Library) & Organization

> 50 endpoints · Tenant auth (`x-tenant-id` + Bearer `accessToken`). CRUD resources expose `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`.
> **Note:** `/api/v1/operations/*` uses **`snake_case`** field names matching the underlying RLS tables shared with `/api/v1/bd`.

## 17 - Operations (`/api/v1/operations`, 39 endpoints)

### Transport (flag: `transport`, `transport:read` / `transport:write`)
- CRUD `/transport/routes` (5) — search: `name, route_code`. `{ route_code, name, name_bn?, monthly_fee, status? }`. `409` on delete if active riders.
- CRUD `/transport/stops` (5) — filter: `route_id`. `{ route_id, name, sequence, pickup_time?, drop_time?, fee? }`.
- CRUD `/transport/vehicles` (5) — filter: `route_id`. `{ registration_no, capacity, route_id?, driver_name?, driver_phone?, helper_name?, fitness_expiry?, tax_token_expiry?, status? }`.
- `GET /transport/assignments` (ABAC) — query: `route_id?`. Active riders only.
- `POST /transport/assignments` — `{ student_id, route_id, stop_id?, vehicle_id?, start_date? }` (`201`). Enforces capacity and one active assignment per student.
- `POST /transport/assignments/:id/end` — ends active assignment.

### Hostel (flag: `hostel`, `hostel:read` / `hostel:write`)
- CRUD `/hostel/rooms` (5) — filters: `building_name, gender_policy`. `{ building_name, room_number, gender_policy: "male"\|"female", bed_capacity, monthly_seat_rent }`. `409` on delete if occupied.
- `GET /hostel/allocations` (ABAC) — active allocations with room details.
- `POST /hostel/allocations` — `{ student_id, room_id, bed_number }` (`201`). Enforces gender policy, capacity, unique bed, and one active bed per student.
- `POST /hostel/allocations/:id/vacate` — vacates bed and decrements occupancy.
- CRUD `/hostel/meal-plans` (5) — `{ name, day_of_week?, breakfast?, lunch?, dinner?, monthly_charge? }`.

### Library (flag: `library`, `library:read` / `library:write`)
- CRUD `/library/books` (5) — filter: `category`; search: `title, author, barcode, isbn`. `{ barcode, title, total_copies, isbn?, title_bn?, author?, category?, shelf? }`. `409` on delete if copies are on loan.
- `GET /library/loans` (ABAC) — query: `page, limit, status?` (`issued`\|`returned`\|`lost`\|`overdue`). Includes computed `accruedFine` (5 BDT/day overdue).
- `POST /library/loans` — `{ book_id, borrower_student_id?, borrower_staff_id?, due_date }` (`201`). Exactly one borrower required; max 3 concurrent loans.
- `POST /library/loans/:id/return` — `{ waiveFine?, condition?: "good"\|"damaged"\|"lost" }`.

## 18 - Organization & Support (`/api/v1/org`, 11 endpoints)

| Endpoint | Permission | Body / Query / Notes |
| :--- | :--- | :--- |
| CRUD `/branches` (5) | `branches:manage` | Search: `name, code`. `{ name, code, address?, phone?, headStaffId?, isMain?, isActive? }`. Main branch or referenced branch cannot be deleted (`409`). |
| `GET /setup-checklist` | `settings:manage` | 9-step first-run onboarding checklist progress. |
| `POST /support/tickets` | `support:tickets` | `{ subject, category: "billing"\|"technical"\|"data_correction"\|"feature_request"\|"training"\|"other", priority?: "low"\|"normal"\|"high"\|"urgent", message }` (`201`). |
| `GET /support/tickets` | `support:tickets` | Query: `page, limit, status?`. |
| `GET /support/tickets/:id` | `support:tickets` | Excludes internal RMS support notes. |
| `POST /support/tickets/:id/reply` | `support:tickets` | `{ message }`. Reopens status to `open` (`409` if `closed`). |
| `POST /support/tickets/:id/close` | `support:tickets` | Closes ticket. |
