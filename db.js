// db.js
const { Pool } = require('pg');

// Railway توفر DATABASE_URL الذي يحتوي على كل تفاصيل الاتصال
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false // ضروري جداً لتجاوز مشاكل الشهادات في الاستضافات السحابية
  }
});

// اختبار الاتصال عند التشغيل لضمان أن كل شيء سليم
pool.connect()
  .then(client => {
    console.log('✅ Connected to Railway PostgreSQL successfully');
    client.release();
  })
  .catch(err => {
    console.error('❌ Database connection error:', err.message);
  });

// دالة تنفيذ الاستعلامات
const query = async (text, params) => {
  try {
    // console.log('📌 Executing query:', text); // يمكنك تفعيله للتصحيح
    const result = await pool.query(text, params);
    return result;
  } catch (err) {
    console.error('❌ Query error:', err.message);
    throw err;
  }
};

module.exports = {
  query,
  pool
};