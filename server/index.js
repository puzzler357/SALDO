const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
require('dotenv').config();

const app = express();
const httpServer = createServer(app);

// CORS configuration
app.use(cors({
  origin: '*', // In production, specify exact origins
  credentials: true
}));

app.use(express.json());

// Socket.IO setup with CORS
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Store connected devices
const connectedDevices = new Map();

// Store recent operations for new clients
const operationHistory = [];
const MAX_HISTORY = 1000;

io.on('connection', (socket) => {
  console.log(`[Server] New client connected: ${socket.id}`);

  // Device registration
  socket.on('register_device', (deviceInfo) => {
    const device = {
      id: deviceInfo.id,
      name: deviceInfo.name,
      socketId: socket.id,
      connectedAt: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
    };

    connectedDevices.set(socket.id, device);
    
    console.log(`[Server] Device registered: ${device.name} (${device.id})`);

    // Send device list to all clients
    io.emit('devices_updated', Array.from(connectedDevices.values()));

    // Send operation history to newly connected device
    socket.emit('operation_history', operationHistory);
  });

  // Handle sync operations
  socket.on('sync_operation', (operation) => {
    console.log(`[Server] Received operation: ${operation.type} ${operation.entity}#${operation.entityId} from device ${operation.deviceId}`);

    // Add to history
    operationHistory.push(operation);
    if (operationHistory.length > MAX_HISTORY) {
      operationHistory.shift(); // Remove oldest
    }

    // Broadcast to all OTHER clients (not the sender)
    socket.broadcast.emit('sync_operation', operation);

    // Send acknowledgment
    socket.emit('operation_ack', {
      operationId: operation.id,
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  });

  // Heartbeat to track device status
  socket.on('heartbeat', () => {
    const device = connectedDevices.get(socket.id);
    if (device) {
      device.lastSeen = new Date().toISOString();
      connectedDevices.set(socket.id, device);
    }
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    const device = connectedDevices.get(socket.id);
    if (device) {
      console.log(`[Server] Device disconnected: ${device.name} (${device.id})`);
      connectedDevices.delete(socket.id);
      
      // Notify all clients
      io.emit('devices_updated', Array.from(connectedDevices.values()));
    }
  });

  // Error handling
  socket.on('error', (error) => {
    console.error(`[Server] Socket error for ${socket.id}:`, error);
  });
});

// REST API for server status
app.get('/status', (req, res) => {
  res.json({
    status: 'running',
    connectedDevices: connectedDevices.size,
    operationHistory: operationHistory.length,
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

app.get('/devices', (req, res) => {
  res.json({
    devices:Array.from(connectedDevices.values())
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Start server
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

httpServer.listen(PORT, HOST, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║                                                            ║
║   GAS LAN Sync Server                                      ║
║   Global Accounting System - Real-time Synchronization    ║
║                                                            ║
║   Status: Running ✓                                        ║
║   Address: http://${HOST}:${PORT}                         ║
║   WebSocket: ws://${HOST}:${PORT}                         ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝
  `);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM received. Closing server...');
  httpServer.close(() => {
    console.log('[Server] Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('[Server] SIGINT received. Closing server...');
  httpServer.close(() => {
    console.log('[Server] Server closed');
    process.exit(0);
  });
});
