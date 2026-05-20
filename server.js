cat << 'EOF' > server.js
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const pty = require('node-pty');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

// تفعيل الـ CORS عشان واجهة Lovable تقدر تتصل بالسيرفر الخارجي مباشرة بدون قيود
app.use(cors({
    origin: "*",
    methods: ["GET", "POST"]
}));
app.use(express.json());

// مسار العمل الافتراضي للمشاريع داخل السيرفر
const WORKSPACE_DIR = path.join(__dirname, 'workspace');
if (!fs.existsSync(WORKSPACE_DIR)) {
    fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
}

// تشغيل الـ WebSockets مع سماح الصلاحيات الخارجية
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

io.on('connection', (socket) => {
    console.log('⚡ متطور اتصل بالسيرفر الخارجي:', socket.id);

    // تشغيل تيرمنال حقيقي Linux داخل السيرفر الخارجي
    const ptyProcess = pty.spawn('/bin/bash', [], {
        name: 'xterm-color',
        cols: 80,
        rows: 24,
        cwd: WORKSPACE_DIR,
        env: process.env
    });

    ptyProcess.on('data', (data) => {
        socket.emit('terminal-output', data);
    });

    socket.on('terminal-input', (data) => {
        ptyProcess.write(data);
    });

    socket.on('disconnect', () => {
        ptyProcess.kill();
        console.log('❌ تم قطع الاتصال بالترمينال:', socket.id);
    });
});

// Endpoint ذكي يستقبله شات جيميناي لكتابة وتحديث الملفات تلقائياً (Agent Mode)
app.post('/api/write-file', (req, res) => {
    const { filePath, content } = req.body;
    if (!filePath || content === undefined) {
        return res.status(400).json({ error: "البيانات المرسلة ناقصة" });
    }
    try {
        const fullPath = path.join(WORKSPACE_DIR, filePath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, content, 'utf8');
        res.json({ success: true, message: `تمت كتابة وتحديث الملف بنجاح: ${filePath}` });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Endpoint لجلب شجرة ملفات المشروع الحية لواجهة المستكشف
app.get('/api/files', (req, res) => {
    const getFiles = (dir) => {
        let results = [];
        if (!fs.existsSync(dir)) return results;
        const list = fs.readdirSync(dir);
        list.forEach((file) => {
            const fullPath = path.resolve(dir, file);
            const stat = fs.statSync(fullPath);
            if (file !== 'node_modules' && !file.startsWith('.')) {
                if (stat && stat.isDirectory()) {
                    results.push({ name: file, type: 'folder', children: getFiles(fullPath) });
                } else {
                    results.push({ name: file, type: 'file', path: path.relative(WORKSPACE_DIR, fullPath) });
                }
            }
        });
        return results;
    };
    try {
        const fileTree = getFiles(WORKSPACE_DIR);
        res.json(fileTree);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// تشغيل السيرفر على البورت السحابي المتغير
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 السيرفر السحابي الإحترافي منطلق ونشط على بورت: ${PORT}`);
});
EOF
