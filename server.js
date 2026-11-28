const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*' },
    pingTimeout: 60000,
    pingInterval: 25000
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/ping', (req, res) => res.send('pong'));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const rooms = {};

io.on('connection', (socket) => {
    socket.on('join-room', ({ roomId, username }) => {
        socket.join(roomId);
        socket.roomId = roomId;
        socket.username = username;

        if (!rooms[roomId]) {
            rooms[roomId] = { users: {}, videoUrl: '', isPlaying: false, currentTime: 0, hostId: socket.id };
        }
        rooms[roomId].users[socket.id] = username;

        io.to(roomId).emit('room-users', Object.values(rooms[roomId].users));
        io.to(roomId).emit('chat-message', { user: 'System', text: `🍿 ${username} ne room join kiya!`, isSystem: true });

        if (rooms[roomId].videoUrl) {
            socket.emit('sync-state', {
                videoUrl: rooms[roomId].videoUrl,
                isPlaying: rooms[roomId].isPlaying,
                currentTime: rooms[roomId].currentTime,
                isHost: rooms[roomId].hostId === socket.id
            });
        }
    });

    socket.on('load-video', ({ roomId, videoUrl, username }) => {
        if (!rooms[roomId]) return;
        rooms[roomId].videoUrl = videoUrl;
        rooms[roomId].isPlaying = true;
        rooms[roomId].currentTime = 0;
        rooms[roomId].hostId = socket.id;

        io.to(roomId).emit('video-loaded', { videoUrl, hostId: socket.id });
        io.to(roomId).emit('chat-message', { user: 'System', text: `🎬 ${username} ne video lagaya!`, isSystem: true });
    });

    socket.on('video-action', ({ roomId, type, currentTime }) => {
        if (!rooms[roomId] || rooms[roomId].hostId !== socket.id) return;
        rooms[roomId].currentTime = currentTime;
        if (type === 'play') rooms[roomId].isPlaying = true;
        if (type === 'pause') rooms[roomId].isPlaying = false;
        socket.to(roomId).emit('video-action', { type, currentTime });
    });

    socket.on('request-sync', (roomId) => {
        if (!rooms[roomId] || !rooms[roomId].videoUrl) return;
        socket.emit('sync-state', {
            videoUrl: rooms[roomId].videoUrl,
            isPlaying: rooms[roomId].isPlaying,
            currentTime: rooms[roomId].currentTime,
            isHost: rooms[roomId].hostId === socket.id
        });
    });

    socket.on('chat-message', (data) => {
        if (data.roomId) io.to(data.roomId).emit('chat-message', data);
    });

    socket.on('send-emoji', ({ roomId, emoji }) => {
        if (roomId) io.to(roomId).emit('show-emoji', emoji);
    });
    socket.on('play-sfx', ({ roomId, sfx, label, user }) => {
        if (roomId) io.to(roomId).emit('play-sfx', { sfx, label, user });
    });
    
    socket.on('disconnect', () => {
        const roomId = socket.roomId;
        if (roomId && rooms[roomId]) {
            const leftUser = rooms[roomId].users[socket.id];
            delete rooms[roomId].users[socket.id];
            const remaining = Object.keys(rooms[roomId].users);
            if (remaining.length === 0) {
                delete rooms[roomId];
            } else {
                if (rooms[roomId].hostId === socket.id) rooms[roomId].hostId = remaining[0];
                io.to(roomId).emit('room-users', Object.values(rooms[roomId].users));
                if (leftUser) io.to(roomId).emit('chat-message', { user: 'System', text: `👋 ${leftUser} room se chale gaye`, isSystem: true });
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on ${PORT}`));
      
