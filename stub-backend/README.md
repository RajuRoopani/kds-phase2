# KDS Phase 2 WebSocket Stub Backend

A lightweight Node.js WebSocket server that simulates the real KDS backend for testing and validation of AC2 (state sync after reconnect) and other WebSocket-dependent acceptance criteria.

## Quick Start

### Installation

```bash
cd stub-backend
npm install
```

### Start the Server

```bash
npm start
```

Or with custom port:

```bash
PORT=8081 npm start
```

The server will start on `ws://localhost:8081` by default.

### Expected Output

```
╔════════════════════════════════════════════════════════════╗
║   KDS Phase 2 WebSocket Stub Backend                       ║
║   Listening on ws://localhost:8081                         ║
║   Auto-transitions orders every 5-10 seconds               ║
║   Sample orders initialized: 5                             ║
╚════════════════════════════════════════════════════════════╝

[CONNECT] Client connected. Total: 1
[TX] STATE_SYNC: 5 orders
```

## Features

### 1. **Real WebSocket Lifecycle**
- Accepts connections on `/` endpoint
- Maintains persistent connection (not HTTP request/response)
- Handles client disconnect and reconnection
- Sends `STATE_SYNC` immediately on connect

### 2. **Sample Orders**
Five sample orders are initialized with varying statuses:

| Order ID   | Customer | Status    | Items | Notes |
|------------|----------|-----------|-------|-------|
| order-001  | Alice Chen | Received | 2 items | Ready for state transitions |
| order-002  | Bob Smith | Preparing | 2 items | Mid-workflow |
| order-003  | Carol White | Ready | 1 item | Late-stage |
| order-004  | David Lee | Received | 3 items | Ready for state transitions |
| order-005  | Emma Johnson | Preparing | 1 item | Mid-workflow |

### 3. **Auto-Transitions**
Orders automatically transition through the workflow every 5-10 seconds:
- **Received** → **Preparing** → **Ready** → **Completed**
- Each transition triggers:
  - Order state update
  - Broadcast `ORDER_UPDATE` message to all connected clients
  - Schedule next transition
- Can be overridden by user actions (ACTION message)

### 4. **Message Types** (Per ARCHITECTURE.md)

#### **Incoming Messages (Server → Client)**

##### **STATE_SYNC**
Sent immediately on connection. Contains the full list of current orders.

```json
{
  "type": "STATE_SYNC",
  "orders": [
    {
      "orderId": "order-001",
      "customerName": "Alice Chen",
      "items": [
        { "itemId": "item-001", "name": "Burger", "quantity": 2 },
        { "itemId": "item-002", "name": "Fries", "quantity": 1 }
      ],
      "status": "Received",
      "createdAt": 1704067200000,
      "updatedAt": 1704067200000,
      "timestamp": 1704067200100
    }
  ],
  "timestamp": 1704067210100
}
```

##### **ORDER_UPDATE**
Sent when an order's status changes (via auto-transition or user action).

```json
{
  "type": "ORDER_UPDATE",
  "orderId": "order-001",
  "status": "Preparing",
  "timestamp": 1704067215000,
  "metadata": {
    "updated_at": 1704067215000,
    "transitioned_by": "system"
  }
}
```

##### **CONFIRMATION**
Sent in response to an ACTION message.

```json
{
  "type": "CONFIRMATION",
  "requestId": "req-uuid-12345",
  "orderId": "order-001",
  "action": "ACCEPT",
  "success": true,
  "timestamp": 1704067220000
}
```

Or on failure:

```json
{
  "type": "CONFIRMATION",
  "requestId": "req-uuid-12345",
  "orderId": "order-999",
  "action": "ACCEPT",
  "success": false,
  "reason": "Order not found: order-999",
  "timestamp": 1704067220000
}
```

##### **ERROR**
Sent when an invalid message is received.

```json
{
  "type": "ERROR",
  "code": "INVALID_MESSAGE",
  "reason": "Unknown message type: INVALID",
  "timestamp": 1704067225000
}
```

#### **Outgoing Messages (Client → Server)**

##### **ACTION**
Sent by client to transition an order's status.

```json
{
  "type": "ACTION",
  "requestId": "req-uuid-67890",
  "orderId": "order-001",
  "action": "ACCEPT",
  "timestamp": 1704067205000
}
```

**Valid Actions by Status:**
- `Received` + **ACCEPT** → `Preparing` (or **CANCEL** → `Cancelled`)
- `Preparing` + **READY** → `Ready` (or **CANCEL** → `Cancelled`)
- `Ready` + **COMPLETE** → `Completed` (or **CANCEL** → `Cancelled`)
- `Completed` / `Cancelled` → No further transitions (terminal states)

##### **STATE_SYNC_REQUEST** (Optional)
Client can request a full state resync (useful after reconnect).

```json
{
  "type": "STATE_SYNC_REQUEST",
  "timestamp": 1704067210000
}
```

### 5. **Reconnection Handling**
- When a client reconnects, server immediately sends `STATE_SYNC` with current state
- Prevents state divergence between client and server
- No message loss (all order updates are broadcast to all clients)

## Testing

### Manual Testing with wscat

Install wscat globally:

```bash
npm install -g wscat
```

Connect to the server:

```bash
wscat -c ws://localhost:8081
```

Send a STATE_SYNC_REQUEST:

```
Connected (press CTRL+C to quit)
> {"type":"STATE_SYNC_REQUEST","timestamp":1704067210000}
< {"type":"STATE_SYNC","orders":[...],"timestamp":1704067210100}
```

Send an ACTION:

```
> {"type":"ACTION","requestId":"req-1","orderId":"order-001","action":"ACCEPT","timestamp":1704067205000}
< {"type":"CONFIRMATION","requestId":"req-1","orderId":"order-001","action":"ACCEPT","success":true,"timestamp":1704067220000}
< {"type":"ORDER_UPDATE","orderId":"order-001","status":"Preparing","timestamp":1704067215000,"metadata":{"updated_at":1704067215000}}
```

### Manual Testing with curl + WebSocket CLI

Using Node.js WebSocket client (create a test file):

```javascript
// test-client.js
const WebSocket = require('ws');

const ws = new WebSocket('ws://localhost:8081');

ws.on('open', () => {
  console.log('Connected!');
  
  // Send ACTION after 2 seconds
  setTimeout(() => {
    const action = {
      type: 'ACTION',
      requestId: 'req-test-1',
      orderId: 'order-001',
      action: 'ACCEPT',
      timestamp: Date.now(),
    };
    console.log('→ Sending ACTION:', JSON.stringify(action));
    ws.send(JSON.stringify(action));
  }, 2000);
});

ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  console.log('← Received:', msg.type, msg);
});

ws.on('close', () => {
  console.log('Disconnected');
  process.exit(0);
});

setTimeout(() => process.exit(0), 10000);
```

Run:

```bash
node test-client.js
```

### Integration Testing with React Frontend

1. **Start the stub backend:**
   ```bash
   cd stub-backend
   npm install
   npm start
   ```

2. **Start the React frontend (in parent directory):**
   ```bash
   npm install
   npm run dev
   ```

3. **Open browser to `http://localhost:5173`** (or Vite's assigned port)

4. **Verify in browser console:**
   - Orders load in kanban board
   - Orders auto-transition every 5-10 seconds
   - Click "Accept" on Received orders → transitions to Preparing
   - Click "Ready" on Preparing orders → transitions to Ready
   - Click "Complete" on Ready orders → transitions to Completed (auto-removes after 5s)
   - Network tab shows WebSocket frames

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8081` | Server port |
| `TRANSITION_INTERVAL` | `5000` | Base auto-transition delay in ms (actual: 5-10s random) |

### Customization

**Change initial orders:**
Edit `SAMPLE_ORDERS` array in `server.js`.

**Change transition timing:**
Modify the `delayMs` calculation in `scheduleAutoTransition()`:
```javascript
const delayMs = Math.random() * 5000 + 5000; // 5-10 seconds
```

**Change port:**
```bash
PORT=8888 npm start
```

## Architecture

### Order Store (In-Memory)

```javascript
{
  "orders": Map<orderId, Order>,
  "transitionTimers": Map<orderId, NodeJS.Timeout>
}
```

- **Normalized state:** One order object per ID
- **In-memory only:** No database persistence (by design for stub)
- **Timers:** Track auto-transition timeouts for cleanup on shutdown

### Message Flow

1. **Client connects** → Server sends `STATE_SYNC`
2. **Order auto-transitions** → Server broadcasts `ORDER_UPDATE` to all clients
3. **Client sends ACTION** → Server validates, updates order, sends `CONFIRMATION`, broadcasts `ORDER_UPDATE`
4. **Client reconnects** → Server immediately sends `STATE_SYNC` again

## Logging

All events are logged to console with timestamps:

```
[CONNECT]    Client connected/disconnected
[RX]         Received message (type, orderId, action)
[TX]         Sent message (type, payload summary)
[CONFIRM]    ACTION confirmed with result
[AUTO]       Auto-transition triggered
[BROADCAST]  ORDER_UPDATE sent to all clients
[ERROR]      Error occurred
[SHUTDOWN]   Server shutting down
```

**Example:**
```
[RX] ACTION: order-001 (action: ACCEPT)
[CONFIRM] ACCEPT: order-001 → Preparing
[BROADCAST] ORDER_UPDATE: order-001 → Preparing
[AUTO] Order order-002 transitioned to Preparing
[BROADCAST] ORDER_UPDATE: order-002 → Preparing
```

## Deployment

### To Staging (30 minutes)

1. **Copy to staging:**
   ```bash
   scp -r stub-backend/ user@staging.example.com:/app/kds/
   ```

2. **SSH and start:**
   ```bash
   ssh user@staging.example.com
   cd /app/kds/stub-backend
   npm install
   PORT=8081 npm start &
   ```

3. **Verify:**
   ```bash
   curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" \
     http://localhost:8081/
   ```

### With PM2 (Production-Ready)

```bash
npm install -g pm2

# Start
pm2 start server.js --name "kds-stub-backend"

# Monitor
pm2 monit

# Logs
pm2 logs kds-stub-backend

# Restart on reboot
pm2 startup
pm2 save
```

## Troubleshooting

### Port Already in Use

```bash
# Find process on port 8081
lsof -i :8081

# Kill it
kill -9 <PID>

# Or use different port
PORT=8082 npm start
```

### Client Can't Connect

1. **Check server is running:**
   ```bash
   ps aux | grep "node server.js"
   ```

2. **Check port is listening:**
   ```bash
   netstat -tlnp | grep 8081
   ```

3. **Verify firewall:** If testing from different machine, ensure port 8081 is open

4. **Check frontend URL:** Frontend should connect to `ws://localhost:8081` (not `ws://127.0.0.1:8081` if testing on different machine; use actual IP)

### No Messages Received

1. **Check WebSocket connection status in browser DevTools:** Network tab → WS frames
2. **Check server logs:** Look for `[CONNECT]`, `[TX]` messages
3. **Verify message format:** Use `wscat` to manually send test messages
4. **Check for errors:** Look for `[ERROR]` in server logs

## Limitations (By Design)

This is a **stub/mock server** for testing, not production-ready:

- **No persistence:** Orders kept in memory only
- **No auth:** No user/session validation
- **No rate limiting:** Can handle ~100s of messages/sec, not designed for 1000s
- **No database:** No permanent storage
- **Single-threaded:** Node.js single process (no clustering)
- **No load balancing:** No horizontal scaling

For production, replace with real backend (Python/Go/Java) with database, auth, load balancing, etc.

## API Contract (For Integration Tests)

The stub backend fully implements the WebSocket schema in `docs/ARCHITECTURE.md`:

✅ **Implements:**
- All message types (STATE_SYNC, ORDER_UPDATE, CONFIRMATION, ERROR, ACTION)
- Status transitions (Received → Preparing → Ready → Completed)
- CANCEL action from any status → Cancelled
- Auto-transitions every 5-10 seconds
- Reconnection with state resync
- Proper validation (order exists, action legal for status)
- Timestamp tracking (createdAt, updatedAt)

✅ **Validates:**
- ORDER_UPDATE has correct status
- CONFIRMATION includes requestId and success flag
- ERROR messages have code and reason
- All timestamps are unix timestamps (milliseconds)

## References

- **Architecture:** `docs/ARCHITECTURE.md`
- **User Story:** AC2 (state sync after reconnect)
- **Integration:** Frontend should connect to `ws://localhost:8081`

## Support

For issues or questions:
1. Check server logs (search for `[ERROR]`)
2. Verify connection with `wscat`
3. Review message format in ARCHITECTURE.md
4. Check browser console for client-side errors
