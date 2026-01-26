require('dotenv').config();
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const FacebookStrategy = require('passport-facebook').Strategy;
const db = require('./db'); 
const multer = require('multer');
const path = require('path');

const app = express();
const fs = require('fs');

// التأكد من أن المجلدات موجودة داخل الـ Volume عند تشغيل السيرفر
const uploadDir = path.join(__dirname, 'uploads');
const coversDir = path.join(uploadDir, 'covers');
const pdfsDir = path.join(uploadDir, 'pdfs');

[uploadDir, coversDir, pdfsDir].forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
});

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        if (file.fieldname === 'cover') cb(null, 'uploads/covers');
        else if (file.fieldname === 'pdf') cb(null, 'uploads/pdfs');
    },
    filename: (req, file, cb) => {
        // إضافة طابع زمني لضمان عدم تكرار الأسماء
        cb(null, Date.now() + '-' + file.originalname);
    }
});

const upload = multer({ storage: storage });
// 1. الإعدادات الأساسية
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// 2. إعداد الجلسة
app.use(session({
  secret: process.env.SESSION_SECRET || 'secret_key_123', 
  resave: false,
  saveUninitialized: false
}));

app.use(passport.initialize());
app.use(passport.session());

/* ---------------- الحماية (Middlewares) ---------------- */

function isAdmin(req, res, next) {
    if (req.isAuthenticated() && req.user.role === 'admin') return next();
    res.status(403).send('🔴 الوصول ممنوع: للمدراء فقط.');
}

function isPublisher(req, res, next) {
    if (req.isAuthenticated() && req.user.role === 'publisher') return next();
    res.status(403).send('🔴 الوصول ممنوع: يجب أن تكون مسجلاً كناشر.');
}

/* ---------------- إعداد multer للرفع ---------------- */
const uploadFiles = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (file.fieldname === 'cover') cb(null, 'uploads/covers');
      else if (file.fieldname === 'pdf') cb(null, 'uploads/pdfs');
    },
    filename: (req, file, cb) => {
      cb(null, Date.now() + path.extname(file.originalname));
    }
  })
}).fields([{ name: 'cover', maxCount: 1 }, { name: 'pdf', maxCount: 1 }]);

/* ---------------- استراتيجيات الدخول ---------------- */
passport.serializeUser((user, done) => done(null, user.id));

passport.deserializeUser(async (id, done) => {
  try {
    const result = await db.query('SELECT * FROM Users WHERE id = $1', [id]);
    if (result.rows.length > 0) {
      done(null, result.rows[0]);
    } else {
      done(null, false);
    }
  } catch (err) {
    console.error("❌ Deserialize Error:", err.message);
    done(err, null);
  }
});

// Google
passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL || "/auth/google/callback"
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      const result = await db.query('SELECT * FROM Users WHERE google_id = $1', [profile.id]);
      if (result.rows.length > 0) return done(null, result.rows[0]);
      const insert = await db.query(
        'INSERT INTO Users (name, email, google_id, role) VALUES ($1, $2, $3, $4) RETURNING *',
        [profile.displayName, profile.emails[0].value, profile.id, 'user']
      );
      done(null, insert.rows[0]);
    } catch (err) { done(err, null); }
  }
));

// Facebook
passport.use(new FacebookStrategy({
    clientID: process.env.FACEBOOK_CLIENT_ID,
    clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
    callbackURL: process.env.FACEBOOK_CALLBACK_URL || "/auth/facebook/callback",
    profileFields: ['id', 'displayName', 'emails']
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails ? profile.emails[0].value : `fb_${profile.id}@makhazin.com`;
      const result = await db.query('SELECT * FROM Users WHERE facebook_id = $1 OR email = $2', [profile.id, email]);
      if (result.rows.length > 0) return done(null, result.rows[0]);
      const insert = await db.query(
        'INSERT INTO Users (name, email, facebook_id, role) VALUES ($1, $2, $3, $4) RETURNING *',
        [profile.displayName, email, profile.id, 'user']
      );
      done(null, insert.rows[0]);
    } catch (err) { done(err, null); }
  }
));

/* ---------------- المسارات العامة ---------------- */

app.get('/', (req, res) => res.render('index'));
app.get('/login', (req, res) => res.render('login'));

app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));
app.get('/auth/google/callback', passport.authenticate('google', { failureRedirect: '/' }), (req, res) => {
    const role = req.user.role;
    if (role === 'admin') return res.redirect('/admin/dashboard');
    if (role === 'publisher') return res.redirect('/publisher/dashboard');
    res.redirect('/home');
});

app.get('/auth/facebook', passport.authenticate('facebook', { scope: ['email'] }));
app.get('/auth/facebook/callback', passport.authenticate('facebook', { failureRedirect: '/login' }), (req, res) => {
    const role = req.user.role;
    if (role === 'admin') return res.redirect('/admin/dashboard');
    if (role === 'publisher') return res.redirect('/publisher/dashboard');
    res.redirect('/home');
});

app.get('/home', async (req, res) => {
  const result = await db.query(`SELECT b.*, u.name AS publisher_name FROM books b JOIN users u ON b.publisher_id = u.id ORDER BY b.id DESC`);
  res.render('user/home', { books: result.rows });
});

app.get('/book/:id', async (req, res) => {
  const result = await db.query(`SELECT b.*, u.name AS publisher_name FROM books b JOIN users u ON b.publisher_id = u.id WHERE b.id = $1`, [req.params.id]);
  res.render('user/book-details', { book: result.rows[0] });
});

app.get('/privacy', (req, res) => {
    res.render('privacy');
});

app.get('/contact', (req, res) => {
    res.render('contact');
});

/* ---------------- نظام الشراء والمكتبة ---------------- */

app.post('/order', async (req, res) => {
  try {
    if (!req.user) return res.redirect('/login');
    const { book_id, type, phone_number } = req.body; 
    await db.query(
      `INSERT INTO Orders (user_id, book_id, type, status, phone_number, delivery_status) VALUES ($1, $2, $3, $4, $5, $6)`,
      [req.user.id, book_id, type, 'completed', phone_number || null, 'قيد التجهيز']
    );
    res.redirect('/my-library'); 
  } catch (err) { res.status(500).send('خطأ في الطلب'); }
});

app.get('/my-library', async (req, res) => {
  if (!req.user) return res.redirect('/login');
  try {
    const result = await db.query(`
      SELECT o.type, o.delivery_status, b.id, b.title, b.cover 
      FROM Orders o 
      JOIN Books b ON o.book_id = b.id 
      WHERE o.user_id = $1 ORDER BY o.id DESC`, [req.user.id]);
    
    const pdfBooks = result.rows.filter(book => book.type === 'pdf');
    const printOrders = result.rows.filter(book => book.type === 'print');
    res.render('user/my-library', { pdfBooks, printOrders });
  } catch (err) { res.status(500).send('خطأ في تحميل المكتبة'); }
});

/* ---------------- القارئ المشفر ---------------- */

app.get('/read/:id', async (req, res) => {
  try {
    if (!req.user) return res.redirect('/login');
    const bookId = req.params.id;
    const order = await db.query('SELECT * FROM Orders WHERE user_id = $1 AND book_id = $2 AND type = $3', [req.user.id, bookId, 'pdf']);
    if (order.rows.length === 0) return res.status(403).send('يجب شراء نسخة PDF أولاً');
    const book = await db.query('SELECT id, title, pdf FROM books WHERE id = $1', [bookId]);
    res.render('user/reader', { book: book.rows[0], user: { username: req.user.name }, lastPage: 1 });
  } catch (err) { res.status(500).send('خطأ في القارئ'); }
});

app.get('/pdf-stream/:id', async (req, res) => {
    const book = await db.query('SELECT pdf FROM books WHERE id = $1', [req.params.id]);
    res.sendFile(path.join(__dirname, 'uploads', 'pdfs', book.rows[0].pdf));
});

/* ---------------- لوحة الناشر ---------------- */

app.get('/publisher/dashboard', isPublisher, async (req, res) => {
  try {
    const publisherId = req.user.id;
    const statsResult = await db.query(`SELECT COUNT(*) FILTER (WHERE o.type = 'pdf')::int as pdf_sales, COUNT(*) FILTER (WHERE o.type = 'print')::int as print_sales FROM Orders o JOIN Books b ON o.book_id = b.id WHERE b.publisher_id = $1`, [publisherId]);
    const booksResult = await db.query(`SELECT b.*, (SELECT COUNT(*)::int FROM Orders WHERE book_id = b.id AND type = 'pdf') as pdf_count, (SELECT COUNT(*)::int FROM Orders WHERE book_id = b.id AND type = 'print') as print_count FROM books b WHERE b.publisher_id = $1 ORDER BY b.id DESC`, [publisherId]);
    const printOrdersResult = await db.query(`SELECT o.id as order_id, u.name as customer_name, b.title as book_title, o.phone_number, o.delivery_status FROM Orders o JOIN Books b ON o.book_id = b.id JOIN Users u ON o.user_id = u.id WHERE b.publisher_id = $1 AND o.type = 'print' ORDER BY o.id DESC`, [publisherId]);

    res.render('publisher/dashboard', { 
        books: booksResult.rows, 
        stats: { pdfSales: statsResult.rows[0].pdf_sales || 0, printSales: statsResult.rows[0].print_sales || 0 }, 
        printOrders: printOrdersResult.rows 
    });
  } catch (err) { res.status(500).send('خطأ في تحميل لوحة الناشر'); }
});

app.get('/pdf-stream/:id', async (req, res) => {
    try {
        const book = await db.query('SELECT pdf FROM books WHERE id = $1', [req.params.id]);
        if (!book.rows[0]) return res.status(404).send('الكتاب غير موجود');
        
        const filePath = path.join(__dirname, 'uploads', 'pdfs', book.rows[0].pdf);
        res.sendFile(filePath);
    } catch (err) {
        res.status(500).send('خطأ في تحميل الملف');
    }
});

// عرض صفحة إضافة كتاب
app.post('/publisher/add-book', isPublisher, uploadFiles, async (req, res) => {
  try {
    const { title, description, price_print, price_pdf } = req.body;
    
    // استخراج أسماء الملفات فقط
    const coverFile = req.files['cover'] ? req.files['cover'][0].filename : null;
    const pdfFile = req.files['pdf'] ? req.files['pdf'][0].filename : null;

    await db.query(
      `INSERT INTO Books (title, description, price_print, price_pdf, cover, pdf, publisher_id) 
       VALUES ($1, $2, $3, $4, $5, $6, $7)`, 
      [title, description, price_print || null, price_pdf || null, coverFile, pdfFile, req.user.id]
    );

    res.redirect('/publisher/dashboard');
  } catch (err) {
    console.error(err);
    res.status(500).send("خطأ في إضافة الكتاب");
  }
});

// --- 1. مسار حذف الكتاب ---
app.post('/publisher/delete-book', isPublisher, async (req, res) => {
    try {
        const { bookId } = req.body;
        const publisherId = req.user.id;

        // التأكد أن الكتاب يخص هذا الناشر قبل الحذف
        await db.query('DELETE FROM Books WHERE id = $1 AND publisher_id = $2', [bookId, publisherId]);
        
        res.redirect('/publisher/dashboard');
    } catch (err) {
        console.error(err);
        res.status(500).send("خطأ أثناء محاولة حذف الكتاب");
    }
});


app.post('/publisher/update-delivery', isPublisher, async (req, res) => {
    try {
        const { orderId, newStatus } = req.body;
        await db.query('UPDATE Orders SET delivery_status = $1 WHERE id = $2', [newStatus, orderId]);
        res.redirect('/publisher/dashboard');
    } catch (err) { res.status(500).send('خطأ في تحديث الحالة'); }
});

// تأكد من وجود هذا المسار قبل أي مسار يحتوي على :id
app.get('/publisher/add-book', isPublisher, (req, res) => {
    res.render('publisher/add-book'); 
});

/* ---------------- لوحة الإدارة ---------------- */

app.get('/admin/dashboard', isAdmin, async (req, res) => {
    try {
        // جلب الإحصائيات
        const uCount = await db.query('SELECT COUNT(*)::int FROM Users');
        const bCount = await db.query('SELECT COUNT(*)::int FROM Books');
        const oCount = await db.query('SELECT COUNT(*)::int FROM Orders');
        const pCount = await db.query("SELECT COUNT(*)::int FROM Users WHERE role = 'publisher'"); // إحصائية الناشرين

        // جلب القوائم
        const usersList = await db.query('SELECT id, name, email, role FROM Users ORDER BY id DESC');
        const booksList = await db.query(`
            SELECT b.id, b.title, u.name as publisher_name 
            FROM Books b 
            JOIN Users u ON b.publisher_id = u.id 
            ORDER BY b.id DESC`);
        
        // جلب الرسائل (تأكد من وجود جدول Messages في القاعدة)
        const messagesResult = await db.query('SELECT * FROM Messages ORDER BY id DESC');

        res.render('admin/dashboard', {
            stats: { 
                users: uCount.rows[0].count, 
                books: bCount.rows[0].count, 
                orders: oCount.rows[0].count,
                publishers: pCount.rows[0].count // أضفنا هذه لتتوافق مع EJS
            },
            users: usersList.rows,
            books: booksList.rows,
            messages: messagesResult.rows // تأكد أن الاسم مطابق هنا
        });
    } catch (err) {
        console.error("Admin Dashboard Error:", err);
        res.status(500).send('خطأ في تحميل لوحة الإدارة');
    }
});
app.post('/admin/delete-message', isAdmin, async (req, res) => {
    const { msgId } = req.body;
    await db.query('DELETE FROM Messages WHERE id = $1', [msgId]);
    res.redirect('/admin/dashboard');
});

app.post('/admin/update-role', isAdmin, async (req, res) => {
    await db.query('UPDATE Users SET role = $1 WHERE id = $2', [req.body.newRole, req.body.userId]);
    res.redirect('/admin/dashboard');
});

app.get('/logout', (req, res, next) => {
    req.logout((err) => {
        if (err) return next(err);
        res.redirect('/');
    });
});

// مسار حذف الكتاب من قبل المدير
app.post('/admin/delete-book', isAdmin, async (req, res) => {
    try {
        const { bookId } = req.body;

        // تنفيذ الحذف (سيتم حذف الكتاب بغض النظر عن الناشر)
        await db.query('DELETE FROM Books WHERE id = $1', [bookId]);
        
        res.redirect('/admin/dashboard');
    } catch (err) {
        console.error("Admin Delete Error:", err);
        // ملاحظة: إذا فشل الحذف بسبب وجود طلبات شراء، سيظهر خطأ Foreign Key
        res.status(500).send("خطأ: لا يمكن حذف كتاب تم شراؤه من قبل مستخدمين، أو حدث خطأ في السيرفر.");
    }
});

// 2. مسار استقبال بيانات النموذج وحفظها
app.post('/contact', async (req, res) => {
    try {
        const { name, email, message } = req.body;

        // التحقق من أن جميع الحقول ممتلئة
        if (!name || !email || !message) {
            return res.send('<script>alert("يرجى ملء جميع الحقول"); window.history.back();</script>');
        }

        // إدخال البيانات في قاعدة البيانات
        await db.query(
            'INSERT INTO Messages (name, email, message) VALUES ($1, $2, $3)',
            [name, email, message]
        );

        // إظهار رسالة نجاح للمستخدم وتوجيهه للرئيسية
        res.send(`
            <script>
                alert("شكراً لتواصلك معنا يا ${name}.. تم استلام رسالتك بنجاح وسنرد عليك قريباً.");
                window.location.href = "/";
            </script>
        `);
    } catch (err) {
        console.error("Contact Form Error:", err);
        res.status(500).send('عذراً، حدث خطأ أثناء إرسال الرسالة. حاول مرة أخرى لاحقاً.');
    }
});

// تأكد من أن هذا في نهاية ملف app.js تماماً
const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Server is running on port ${PORT}`);
});