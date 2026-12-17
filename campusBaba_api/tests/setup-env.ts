// Imported first by every test entry point: unit/HTTP tests use the in-memory persistence
// driver; PostgreSQL behaviour is covered separately by tests/persistence.pglite.test.ts.
process.env.DB_DRIVER = process.env.DB_DRIVER || "memory";
process.env.SIGNUP_REQUIRE_OTP = process.env.SIGNUP_REQUIRE_OTP || "false";
