const { Pool } = require('pg');

// التحقق من وجود الرابط قبل المحاولة
if (!process.env.DATABASE_URL) {
    console.error("❌ ERROR: DATABASE_URL is not defined in environment variables!");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false // ضروري جداً لـ Railway
  }
});

module.exports = {
  query: async (text, params) => {
    try {
      const res = await pool.query(text, params);
      return res;
    } catch (err) {
      console.error('❌ Database Query Error:', err.message);
      throw err;
    }
  },
  pool
};