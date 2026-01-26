// db.js
const { Pool } = require('pg');

// إعداد الاتصال بقاعدة البيانات عبر متغيرات البيئة
const pool = new Pool({
  user: process.env.DB_USER,       // اسم المستخدم
  host: process.env.DB_HOST,       // السيرفر (مثلاً: localhost)
  database: process.env.DB_NAME,   // اسم قاعدة البيانات
  password: process.env.DB_PASS,   // كلمة المرور
  port: process.env.DB_PORT || 5432, // المنفذ الافتراضي لـ PostgreSQL
    connectionString: process.env.DATABASE_URL, // هذا السطر هو الأهم
  ssl: {
    rejectUnauthorized: false // ضروري جداً للاتصال بقواعد البيانات السحابية
  }
});


module.exports = {
  query: (text, params) => pool.query(text, params),
};

// اختبار الاتصال عند تشغيل السيرفر
pool.connect()
  .then(client => {
    console.log('✅ Connected to PostgreSQL');
    client.release();
  })
  .catch(err => {
    console.error('❌ Database connection error:', err.stack);
  });

// دالة عامة لتنفيذ الاستعلامات مع تسجيل الاستعلامات
const query = async (text, params) => {
  try {
    console.log('📌 Executing query:', text, params);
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