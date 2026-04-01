/**
 * KDS Phase 2 WebSocket Stub Backend
 * A lightweight Node.js WebSocket server that simulates the real KDS backend.
 * 
 * Implements the exact schema from ARCHITECTURE.md:
 * - Handles WebSocket connections on port 8081
 * - Implements all message types: STATE_SYNC, ACTION, ORDER_UPDATE, CONFIRMATION, ERROR
 * - Auto-transitions orders through Received → Preparing → Ready → Completed
 * - Handles reconnections with state synchronization
 * 
 * Port: 8081 (configurable via PORT env var)
 * Start: node stub-backend/server.js
 */

const WebSocket = require('ws');
const http = require('http');

// Configuration
const PORT = process.env.PORT || 8081;
const AUTO_TRANSITION_INTERVAL = process.env.TRANSITION_INTERVAL || 5000; // 5-10 sec per spec

// Sample orders for initial state
const SAMPLE_ORDERS = [
  {
    orderId: 'order-001',
    customerName: 'Alice Chen',
    items: [
      { itemId: 'item-001', name: 'Burger', quantity: 2 },
      { itemId: 'item-002', name: 'Fries', quantity: 1 },
    ],
    status: 'Received',
    createdAt: Date.now() - 120000,
    updatedAt: Date.now() - 120000,
  },
  {
    orderId: 'order-002',
    customerName: 'Bob Smith',
    items: [
      { itemId: 'item-003', name: 'Pizza', quantity: 1 },
      { itemId: 'item-004', name: 'Salad', quantity: 2 },
    ],
    status: 'Preparing',
    createdAt: Date.now() - 90000,
    updatedAt: Date.now() - 60000,
  },
  {
    orderId: 'order-003',
    customerName: 'Carol White',
    items: [
      { itemId: 'item-005', name: 'Sandwich', quantity: 1 },
    ],
    status: 'Ready',
    createdAt: Date.now() - 60000,
    updatedAt: Date.now() - 30000,
  },
  {
    orderId: 'order-004',
    customerName: 'David Lee',
    items: [
      { itemId: 'item-006', name: 'Pasta', quantity: 1 },
      { itemId: 'item-007', name: 'Bread', quantity: 1 },
      { itemId: 'item-008', name: 'Dessert', quantity: 1 },
    ],
    status: 'Received',
    createdAt: Date.now() - 30000,
    updatedAt: Date.now() - 30000,
  },
  {
    orderId: 'order-005',
    customerName: 'Emma Johnson',
    items: [
      { itemId: 'item-009', name: 'Smoothie', quantity: 2 },
    ],
    status: 'Preparing',
    createdAt: Date.now() - 45000,
    updatedAt: Date.now() - 15000,
  },
];

// Status transitions: Received → Preparing → Ready → Completed
const STATUS_TRANSITIONS = {
  'Received': 'Preparing',
  'Preparing': 'Ready',
  'Ready': 'Completed',
  'Completed': null, // terminal
  'Cancelled': null, // terminal
};

// ============================================================================
// Order State Store (in-memory)
// ============================================================================

class OrderStore {
  constructor() {
    // Normalized: Map<orderId, OrderData>
    this.orders = new Map();
    
    // Track pending auto-transitions (for cleanup on shutdown)
    this.transitionTimers = new Map();
    
    // Initialize with sample orders
    SAMPLE_ORDERS.forEach(order => {
      this.orders.set(order.orderId, { ...order });
    });
  }

  getOrder(orderId) {
    return this.orders.get(orderId);
  }

  getAllOrders() {
    return Array.from(this.orders.values());
  }

  upsertOrder(order) {
    // Update order's timestamp for conflict detection
    order.updatedAt = Date.now();
    this.orders.set(order.orderId, order);
  }

  removeOrder(orderId) {
    this.orders.delete(orderId);
  }

  // Get all active orders (exclude very old completed/cancelled if needed)
  getActiveOrders() {
    // For MVP, return all orders (client will auto-dismiss)
    return Array.from(this.orders.values());
  }

  // Schedule auto-transition for an order
  scheduleAutoTransition(orderId) {
    const order = this.getOrder(orderId);
    if (!order) return;

    // Clear existing timer if any
    if (this.transitionTimers.has(orderId)) {
      clearTimeout(this.transitionTimers.get(orderId));
    }

    const nextStatus = STATUS_TRANSITIONS[order.status];
    if (!nextStatus) {
      // Terminal state, no transition
      return;
    }

    // Random delay between 5-10 seconds (per spec: "every 5-10 sec")
    const delayMs = Math.random() * 5000 + 5000;

    const timer = setTimeout(() => {
      order.status = nextStatus;
      order.updatedAt = Date.now();
      
      // Log transition
      console.log(`[AUTO] Order ${orderId} transitioned to ${nextStatus}`);

      // Broadcast to all connected clients
      this.broadcastOrderUpdate(order);

      // Schedule next transition if not terminal
      if (STATUS_TRANSITIONS[nextStatus]) {
        this.scheduleAutoTransition(orderId);
      }

      this.transitionTimers.delete(orderId);
    }, delayMs);

    this.transitionTimers.set(orderId, timer);
  }

  broadcastOrderUpdate(order) {
    if (wsServer && wsServer.clients) {
      const message = {
        type: 'ORDER_UPDATE',
        orderId: order.orderId,
        status: order.status,
        timestamp: Date.now(),
        metadata: {
          updated_at: order.updatedAt,
        },
      };

      const payload = JSON.stringify(message);
      wsServer.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      });

      console.log(`[BROADCAST] ORDER_UPDATE: ${order.orderId} → ${order.status}`);
    }
  }

  clearAllTimers() {
    this.transitionTimers.forEach(timer => clearTimeout(timer));
    this.transitionTimers.clear();
  }
}

// ============================================================================
// WebSocket Server Setup
// ============================================================================

const server = http.createServer();
const wsServer = new WebSocket.Server({ server });
const orderStore = new OrderStore();

// Start auto-transitions for initial sample orders
orderStore.getAllOrders().forEach(order => {
  if (!STATUS_TRANSITIONS[order.status]) return; // skip terminal states
  orderStore.scheduleAutoTransition(order.orderId);
});

// ============================================================================
// WebSocket Message Handlers
// ============================================================================

wsServer.on('connection', (ws) => {
  console.log(`[CONNECT] Client connected. Total: ${wsServer.clients.size}`);

  // On connection, send initial STATE_SYNC
  const stateSyncMessage = {
    type: 'STATE_SYNC',
    orders: orderStore.getActiveOrders(),
    timestamp: Date.now(),
  };

  ws.send(JSON.stringify(stateSyncMessage));
  console.log(`[TX] STATE_SYNC: ${stateSyncMessage.orders.length} orders`);

  // Message handler
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString());
      handleMessage(ws, message);
    } catch (err) {
      console.error(`[ERROR] Failed to parse message: ${err.message}`);
      const errorResponse = {
        type: 'ERROR',
        code: 'INVALID_MESSAGE',
        reason: `Invalid JSON: ${err.message}`,
        timestamp: Date.now(),
      };
      ws.send(JSON.stringify(errorResponse));
    }
  });

  ws.on('close', () => {
    console.log(`[DISCONNECT] Client disconnected. Total: ${wsServer.clients.size}`);
  });

  ws.on('error', (err) => {
    console.error(`[WS_ERROR] ${err.message}`);
  });
});

/**
 * Handle incoming WebSocket messages
 */
function handleMessage(ws, message) {
  const { type, requestId, orderId, action, timestamp } = message;

  console.log(`[RX] ${type}: ${orderId || 'N/A'} (action: ${action || 'N/A'})`);

  switch (type) {
    case 'ACTION':
      handleAction(ws, message);
      break;

    case 'STATE_SYNC_REQUEST':
      handleStateSyncRequest(ws, message);
      break;

    default:
      const errorResponse = {
        type: 'ERROR',
        code: 'INVALID_MESSAGE',
        reason: `Unknown message type: ${type}`,
        timestamp: Date.now(),
      };
      ws.send(JSON.stringify(errorResponse));
      console.log(`[ERROR] Unknown message type: ${type}`);
  }
}

/**
 * Handle ACTION message (state transition request from client)
 * 
 * Valid transitions:
 * - Received + ACCEPT  → Preparing
 * - Received + CANCEL  → Cancelled
 * - Preparing + READY  → Ready
 * - Preparing + CANCEL → Cancelled
 * - Ready + COMPLETE   → Completed
 * - Ready + CANCEL     → Cancelled
 */
function handleAction(ws, message) {
  const { requestId, orderId, action, timestamp } = message;

  // Validate order exists
  const order = orderStore.getOrder(orderId);
  if (!order) {
    const errorResponse = {
      type: 'CONFIRMATION',
      requestId,
      orderId,
      action,
      success: false,
      reason: `Order not found: ${orderId}`,
      timestamp: Date.now(),
    };
    ws.send(JSON.stringify(errorResponse));
    console.log(`[REJECT] Order not found: ${orderId}`);
    return;
  }

  // Validate action is legal for current status
  const isValidTransition = validateTransition(order.status, action);
  if (!isValidTransition) {
    const errorResponse = {
      type: 'CONFIRMATION',
      requestId,
      orderId,
      action,
      success: false,
      reason: `Invalid action ${action} for status ${order.status}`,
      timestamp: Date.now(),
    };
    ws.send(JSON.stringify(errorResponse));
    console.log(`[REJECT] Invalid action ${action} for status ${order.status}`);
    return;
  }

  // Apply state transition
  let newStatus;
  if (action === 'CANCEL') {
    newStatus = 'Cancelled';
  } else if (action === 'ACCEPT') {
    newStatus = 'Preparing';
  } else if (action === 'READY') {
    newStatus = 'Ready';
  } else if (action === 'COMPLETE') {
    newStatus = 'Completed';
  }

  // Update order
  order.status = newStatus;
  order.updatedAt = Date.now();
  orderStore.upsertOrder(order);

  // Send CONFIRMATION back to requester
  const confirmation = {
    type: 'CONFIRMATION',
    requestId,
    orderId,
    action,
    success: true,
    timestamp: Date.now(),
  };
  ws.send(JSON.stringify(confirmation));
  console.log(`[CONFIRM] ${action}: ${orderId} → ${newStatus}`);

  // Broadcast ORDER_UPDATE to all clients (including requester)
  orderStore.broadcastOrderUpdate(order);

  // Cancel auto-transition for this order and reschedule
  // (since it was manually transitioned)
  if (orderStore.transitionTimers.has(orderId)) {
    clearTimeout(orderStore.transitionTimers.get(orderId));
    orderStore.transitionTimers.delete(orderId);
  }
  if (STATUS_TRANSITIONS[newStatus]) {
    orderStore.scheduleAutoTransition(orderId);
  }
}

/**
 * Validate if action is legal for current status
 */
function validateTransition(status, action) {
  const validActions = {
    'Received': ['ACCEPT', 'CANCEL'],
    'Preparing': ['READY', 'CANCEL'],
    'Ready': ['COMPLETE', 'CANCEL'],
    'Completed': [], // terminal
    'Cancelled': [], // terminal
  };

  return validActions[status]?.includes(action) || false;
}

/**
 * Handle explicit STATE_SYNC_REQUEST from client
 * (client requests resync after reconnect)
 */
function handleStateSyncRequest(ws, message) {
  const { timestamp } = message;

  const stateSyncMessage = {
    type: 'STATE_SYNC',
    orders: orderStore.getActiveOrders(),
    timestamp: Date.now(),
  };

  ws.send(JSON.stringify(stateSyncMessage));
  console.log(`[TX] STATE_SYNC (on request): ${stateSyncMessage.orders.length} orders`);
}

// ============================================================================
// Server Startup & Shutdown
// ============================================================================

server.listen(PORT, () => {
  console.log(`\n╔════════════════════════════════════════════════════════════╗`);
  console.log(`║   KDS Phase 2 WebSocket Stub Backend                       ║`);
  console.log(`║   Listening on ws://localhost:${PORT}                         ║`);
  console.log(`║   Auto-transitions orders every 5-10 seconds               ║`);
  console.log(`║   Sample orders initialized: ${SAMPLE_ORDERS.length}                                    ║`);
  console.log(`╚════════════════════════════════════════════════════════════╝\n`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('\n[SHUTDOWN] SIGTERM received, closing...');
  orderStore.clearAllTimers();
  wsServer.close(() => {
    console.log('[SHUTDOWN] WebSocket server closed');
    server.close(() => {
      console.log('[SHUTDOWN] HTTP server closed');
      process.exit(0);
    });
  });
});

process.on('SIGINT', () => {
  console.log('\n[SHUTDOWN] SIGINT received, closing...');
  orderStore.clearAllTimers();
  wsServer.close(() => {
    console.log('[SHUTDOWN] WebSocket server closed');
    server.close(() => {
      console.log('[SHUTDOWN] HTTP server closed');
      process.exit(0);
    });
  });
});
