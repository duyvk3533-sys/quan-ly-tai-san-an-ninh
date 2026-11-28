const db = require('../config/database');

exports.getAllAssets = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT a.*, c.name AS category
            FROM assets AS a
            JOIN categories AS c ON c.id = a.category_id
            ORDER BY a.created_at DESC, a.id DESC
        `);
        res.json(rows);
    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({ message: 'Lỗi truy xuất dữ liệu' });
    }
};
