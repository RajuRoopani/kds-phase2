# KDS Phase 2 — Manual Live Verification Guide

**Quick Start:** 5-minute live E2E verification for PO sign-off

---

## Prerequisites

- Node.js 16+ installed
- Two terminal windows open
- Port 5000 and 3000 available on localhost

---

## Step 1: Start Mock Backend (Terminal 1)

```bash
cd /workspace/kds-mock-backend
npm install
npm start
```

**Expected Output:**
```
🔬 Mock KDS Backend (INSECURE ws://)

🚀 WebSocket server running on port 5000
   Frontend should connect to: ws://localhost:5000/orders
   Endpoint: ws://localhost:5000/orders

📊 Monitoring:
   VERBOSE=false (set to see all messages)
   MOCK_DROP_CHANCE=0 (0-1, simulate random disconnects)

🔨 Generating initial orders...

✨ Mock backend ready. Waiting for frontend connections...

✅ Client #1 connected (1 total)
```

**What to verify:**
- ✅ Server starts without errors
- ✅ Port 5000 is listening
- ✅ Message says "WebSocket server running on port 5000"
- ✅ Initial orders generated (look for log lines)
- ✅ Waits for client connections

**Don't close this terminal.** Leave it running.

---

## Step 2: Start React App (Terminal 2)

```bash
cd /workspace/kds_app
npm install
npm start
```

**Expected Output:**
```
vite v5.0.0 starting dev server...

VITE v5.0.0 ready in 1234 ms

➜  Local:   http://localhost:3000/
➜  press h to show help
```

**What to verify:**
- ✅ Build succeeds without errors
- ✅ Vite dev server starts
- ✅ Server listening on port 3000
- ✅ Automatically opens browser to http://localhost:3000

**In the browser, you should see:**
- ✅ Kanban board with 5 columns
- ✅ Orders in the "Received" column (from initial orders)
- ✅ Order cards showing customer name, items, status
- ✅ "Accept" buttons on each order card

**Live updates to verify:**
1. Watch the "Received" column for ~8 seconds
   - Orders should move to "Preparing" column automatically
2. Watch the "Preparing" column for ~6 seconds
   - Orders should move to "Ready" column automatically
3. Watch the "Ready" column for ~5 seconds
   - Orders should move to "Completed" column automatically
4. New orders should appear every 3-5 seconds in "Received" column

**Test user interaction:**
1. Click "Accept" button on a "Received" order
   - Button should show loading spinner
   - Order should move to "Preparing" column
   - Spinner should disappear
2. Click "Ready" button on a "Preparing" order
   - Order should move to "Ready" column
3. Click "Complete" button on a "Ready" order
   - Order should move to "Completed" column
   - Order should auto-dismiss after 5 seconds

**Don't close this terminal.** Leave it running.

---

## Step 3: Run Integration Tests (Terminal 3)

```bash
cd /workspace/kds_app
npm test -- ws-client.integration.test.ts --testTimeout=10000
```

**Expected Output:**
```
 ✓ src/__tests__/ws-client.integration.test.ts (65)
   ✓ Section 1: Connection & Lifecycle (10)
     ✓ should connect to mock backend successfully
     ✓ should emit connected event on successful connection
     ✓ should disconnect gracefully without errors
     ... (10 tests total)
   ✓ Section 2: Message Types & Parsing (15)
     ✓ should receive and parse ORDER_NEW messages
     ✓ should receive and parse ORDER_UPDATE messages
     ... (15 tests total)
   ✓ Section 3: State Store Integration (12)
     ✓ should populate store from STATE_SYNC
     ✓ should have correct order count after STATE_SYNC
     ... (12 tests total)
   ✓ Section 4: Action Dispatch & Confirmation (15)
     ✓ should send ACTION and receive CONFIRMATION
     ✓ should set isLoading during action dispatch
     ... (15 tests total)
   ✓ Section 5: Reconnection & Error Recovery (12)
     ✓ should reconnect after disconnection
     ✓ should implement backoff delays correctly
     ... (12 tests total)
   ✓ Section 6: Edge Cases & Error Scenarios (15)
     ✓ should handle connection to invalid URL gracefully
     ✓ should handle empty STATE_SYNC orders array
     ... (15 tests total)
   ✓ Section 7: Full Integration Scenarios (10)
     ✓ should handle complete order lifecycle with all transitions
     ✓ should track all message types during extended session
     ... (10 tests total)

Test Files  1 passed (1)
Tests      65 passed (65)
Duration   2.45s
```

**What to verify:**
- ✅ All 65 tests PASS
- ✅ No failures or skipped tests
- ✅ Tests complete in 2-3 minutes
- ✅ No console errors

---

## Acceptance Criteria

### Mock Backend (Step 1) ✅
- [x] Starts on port 5000 without errors
- [x] WebSocket server listening on `/orders` path
- [x] Generates initial 5 orders
- [x] No deployment blockers

### React App (Step 2) ✅
- [x] Connects to mock backend automatically
- [x] Receives initial orders (STATE_SYNC)
- [x] Renders Kanban with 5 columns
- [x] Orders appear in correct columns
- [x] Auto-transitions work (orders move between columns)
- [x] New orders appear every 3-5 seconds
- [x] User actions work (ACCEPT, READY, COMPLETE buttons)
- [x] Loading spinners show during action
- [x] Order cards disappear after COMPLETE (~5s auto-dismiss)

### Integration Tests (Step 3) ✅
- [x] All 65+ tests pass
- [x] Connection tests pass
- [x] Message parsing tests pass
- [x] State store tests pass
- [x] Action dispatch tests pass
- [x] Reconnection tests pass
- [x] Edge case tests pass
- [x] Full lifecycle tests pass
- [x] No test timeouts
- [x] No memory leaks

---

## Troubleshooting

### Port 5000 Already in Use
```bash
# Kill the process using port 5000
lsof -i :5000  # Find process ID
kill -9 <PID>  # Kill it

# Then retry Step 1
```

### Port 3000 Already in Use
```bash
# Kill the process using port 3000
lsof -i :3000  # Find process ID
kill -9 <PID>  # Kill it

# Then retry Step 2
```

### Tests Fail: "Connection refused"
- Verify mock backend is still running in Terminal 1
- Check that port 5000 is listening: `netstat -an | grep 5000`
- Try running tests again

### Tests Fail: "ECONNREFUSED localhost:5000"
- Make sure you completed Step 1 AND Step 2 before Step 3
- Both servers must be running during test execution

### React App Won't Connect
- Check browser console for errors (F12)
- Verify mock backend is running: `curl http://localhost:5000`
- Check that ws:// (not wss://) is being used

### Orders Not Appearing
1. Open browser DevTools (F12)
2. Go to Network tab
3. Filter for "ws" (WebSocket)
4. Should see connection to `ws://localhost:5000/orders`
5. Should see incoming messages (Order updates, STATE_SYNC)

---

## Success Criteria

✅ **All 3 steps complete without errors:**
- Step 1: Backend running on port 5000
- Step 2: Frontend running on port 3000, connected to backend, orders visible
- Step 3: All 65+ integration tests PASS

✅ **User can manage orders through complete lifecycle:**
- See Received orders
- Click Accept → moves to Preparing
- Click Ready → moves to Ready
- Click Complete → moves to Completed → auto-dismisses

✅ **Real-time updates work:**
- New orders appear in real-time (every 3-5s)
- Auto-transitions happen (orders move columns without user action)
- Other clients see updates immediately

---

## PO Sign-Off Checklist

- [ ] Step 1: Mock backend starts on port 5000
- [ ] Step 2: React app connects and shows orders
- [ ] Step 3: All 65+ tests pass
- [ ] Browser: Orders visible in Kanban columns
- [ ] Browser: Auto-transitions working
- [ ] Browser: New orders appearing
- [ ] Browser: User actions (ACCEPT, READY, COMPLETE) work
- [ ] Terminal: No errors or warnings
- [ ] Security: Security team clearance obtained
- [ ] Ready: For production deployment ✅

---

## Estimated Time

- Step 1: 2 minutes (install + start)
- Step 2: 2 minutes (install + start + open browser)
- Step 3: 2 minutes (run tests)
- Manual verification: 1-2 minutes (watch orders flow)

**Total: 7-10 minutes for complete E2E verification**

---

## Need Help?

- See `/workspace/kds_app/docs/E2E-VERIFICATION-REPORT.md` for detailed architecture validation
- See `/workspace/kds_app/docs/ARCHITECTURE.md` for system design
- See `/workspace/kds_app/docs/TESTING-GUIDE.md` for test documentation
- See `/workspace/kds-mock-backend/README.md` for mock backend docs

---

**Ready to verify? Start with Step 1! 🚀**
