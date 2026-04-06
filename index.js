const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const path = require('path');

// Phục vụ các file tĩnh trong thư mục public
app.use(express.static(path.join(__dirname, 'public')));

// Quản lý danh sách phòng bida
let rooms = {};

io.on('connection', (socket) => {
    console.log('⚡ Cơ thủ mới kết nối:', socket.id);

    // Gửi danh sách phòng khi người dùng vào Lobby
    socket.on('get-rooms', () => {
        sendRoomList(socket);
    });

    // LOGIC TẠO PHÒNG (Lưu mật khẩu an toàn)
    socket.on('create-room', (data) => {
        const roomId = "room_" + Date.now() + Math.random().toString(36).substr(2, 4);
        
        rooms[roomId] = {
            id: roomId,
            name: data.name || "Phòng bida",
            mode: data.mode || "8ball",
            password: String(data.pass || "").trim(),
            players: [
                { id: socket.id, name: data.host }
            ]
        };

        socket.join(roomId);

        // Phản hồi cho chủ phòng
        socket.emit('join-success', { 
            roomId: roomId, 
            role: 'p1', 
            mode: rooms[roomId].mode 
        });

        // Cập nhật Lobby cho toàn server (Hiện 1/2)
        broadcastRoomList();
    });

    // LOGIC VÀO PHÒNG: CHECK MẬT KHẨU & SĨ SỐ
    socket.on('join-room', (data) => {
        const room = rooms[data.roomId];

        // 1. Check phòng tồn tại
        if (!room) {
            socket.emit('error-msg', 'Phòng này đã bị giải tán hoặc không tồn tại!');
            return;
        }

        // 2. Check sĩ số (Chặn nếu đã 2/2)
        if (room.players.length >= 2) {
            socket.emit('error-msg', 'Phòng đã đầy (2/2)! Vui lòng chọn phòng khác.');
            return;
        }

        // 3. CHECK MẬT KHẨU (Bảo mật tối đa)
        const tryPass = String(data.pass || "").trim();
        if (room.password !== "" && room.password !== tryPass) {
            socket.emit('error-msg', 'Sai mật khẩu! Bạn không thể vào phòng này.');
            return;
        }

        // 4. Cho phép gia nhập
        room.players.push({ id: socket.id, name: data.playerName });
        socket.join(data.roomId);

        // Báo thành công cho người chơi 2
        socket.emit('join-success', { 
            roomId: room.id, 
            role: 'p2', 
            mode: room.mode 
        });

        // Cập nhật tên cho cả 2 người trong phòng
        io.to(room.id).emit('player-update', {
            p1: room.players[0].name,
            p2: room.players[1].name
        });

        // Cập nhật Lobby (Phòng giờ đã 2/2)
        broadcastRoomList();
    });

    // TRUYỀN DỮ LIỆU CÚ ĐÁNH
    socket.on('shot', (data) => {
        socket.to(data.roomId).emit('sync-shot', {
            angle: data.angle,
            power: data.power,
            spin: data.spin || { x: 0, y: 0 }
        });
    });

    socket.on('chat-message', (data) => {
        const roomId = String(data?.roomId || '');
        const room = rooms[roomId];
        if (!room) return;

        const sender = room.players.find((p) => p.id === socket.id);
        if (!sender) return;

        const text = String(data?.text || '').trim().slice(0, 180);
        if (!text) return;

        io.to(roomId).emit('chat-message', {
            sender: sender.name,
            senderId: socket.id,
            text,
            ts: Date.now()
        });
    });

    // XỬ LÝ KHI THOÁT PHÒNG
    socket.on('leave-room', (roomId) => {
        handleExit(socket, roomId);
    });

    socket.on('disconnect', () => {
        for (let roomId in rooms) {
            const player = rooms[roomId].players.find(p => p.id === socket.id);
            if (player) {
                handleExit(socket, roomId);
                break;
            }
        }
    });

    function handleExit(leavingSocket, roomId) {
        if (rooms[roomId]) {
            console.log(`Phòng ${roomId} đã bị xóa do có người rời đi.`);
            io.to(roomId).emit('opponent-disconnected'); 
            delete rooms[roomId];
            broadcastRoomList();
        }
    }

    function broadcastRoomList() {
        const list = getFormattedRooms();
        io.emit('update-room-list', list);
    }

    function sendRoomList(target) {
        target.emit('update-room-list', getFormattedRooms());
    }

    // Chỉ gửi thông tin cần thiết về Client (Không gửi pass thật)
    function getFormattedRooms() {
        return Object.values(rooms).map(r => {
            const n = Array.isArray(r.players) ? r.players.length : 0;
            return {
                id: r.id,
                name: r.name,
                mode: r.mode,
                hasPass: r.password !== '',
                count: n,
                playerCount: n
            };
        });
    }
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
    console.log(`🚀 SERVER PRO ĐÃ SẴN SÀNG TẠI PORT: ${PORT}`);
});
