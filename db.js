const { Pool } = require('pg');

// طباعة الرابط (للتأكد فقط) - سيظهر في اللوجز أول 10 أحرف منه للأمان
if (process.env.DATABASE_URL) {
    console.log("✅ DATABASE_URL is detected: ", process.env.DATABASE_URL.substring(0, 15) + "...");
} else {
    console.error("❌ CRITICAL ERROR: DATABASE_URL is missing from Environment Variables!");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};