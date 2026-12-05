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



// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
});

// Start server
app.listen(PORT, async () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
});

module.exports = app;