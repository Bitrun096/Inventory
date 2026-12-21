const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const { pool: db } = require('./Config/config'); 

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use('/api/accounts', require('./User/accounts')(db));
app.use('/api/auth', require('./User/login')(db));
app.use('/api/categories', require('./stock/add_category')(db));
app.use('/api/stationary', require('./stock/add_stationary')(db));
app.use('/api/departments', require('./User/add_department')(db));
app.use('/api/withdrawals', require('./stock/stationery_withdrawal')(db));
app.use('/api/menu-permissions', require('./Components/menu_controller')(db));
app.use('/api/classrooms', require('./classroom/add_classroom')(db));
app.use('/api/classroom-items', require('./classroom/add_classroom_item')(db));
app.use('/api/restock', require('./stock/restock_stationary')(db));
app.use('/api/notifications', require('./Components/notifications')(db));
app.use('/api/delete-history', require('./Components/delete_history').createDeleteHistoryRouter(db));
app.use('/api/item-requests', require('./stock/request_item')(db));
app.use('/api/item-requests', require('./stock/approve_request')(db));


// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
});

// Start server
app.listen(PORT, '0.0.0.0', async () => {
    console.log(`Server listening on port ${PORT} (all network interfaces)`);
});

module.exports = app;