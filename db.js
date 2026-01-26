const { Pool } = require('pg');

const pool = new Pool({
    // إذا وجد الرابط السحابي يستخدمه، وإلا سيطبع خطأ واضحاً
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// اختبار الاتصال فور تشغيل السيرفر
pool.connect((err, client, release) => {
    if (err) {
        return console.error('❌ Database connection FAIL:', err.message);
    }
    console.log('✅ Database connection SUCCESS');
    release();
});

module.exports = {
    query: (text, params) => pool.query(text, params),
    pool: pool
};