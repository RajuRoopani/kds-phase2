# KDS Phase 2 — Security Review Checklist

**Generated:** 2025 (Final Gate)  
**Scope:** Phase 2 deliverables (WebSocket integration, order state management, Kanban UI)  
**Reviewer:** Security Engineer  
**Status:** Pending Review

---

## Security Review Checklist (12 Items)

### 1. Authentication & Authorization
- [ ] Verify WebSocket handshake includes auth token validation (Bearer token in query param or header)
- [ ] Confirm backend rejects unauthenticated connection attempts (HTTP 401/403 before WS upgrade)
- [ ] Check that `transitioned_by` user ID is logged in ORDER_UPDATE metadata for audit trail
- [ ] Verify authorization checks prevent users from modifying other users' orders (if applicable)

### 2. Input Validation
- [ ] Frontend validates ACTION message fields (orderId is UUID/string, action is enum)
- [ ] Backend re-validates ALL user input from WebSocket (never trust client):
  - [ ] orderId exists in database
  - [ ] action is one of [ACCEPT, READY, COMPLETE, CANCEL]
  - [ ] current order status allows this action (state machine validation)
  - [ ] message size limits enforced (reject >1MB messages)

### 3. Secrets & Credentials
- [ ] Auth tokens are NOT logged or echoed in error messages
- [ ] Env variables used for backend URL, DB connection strings, auth keys
- [ ] No hardcoded API keys or secrets in frontend code
- [ ] WebSocket connection uses WSS (secure WebSocket) in production (not WS)

### 4. Rate Limiting & DDoS Protection
- [ ] Per-session rate limit: max 10 ACTIONs/second per kitchen staff member
- [ ] Global rate limit: circuit breaker for >1000 messages/sec across all clients
- [ ] Verify backend returns ERROR (RATE_LIMIT) without disconnecting on limit exceeded
- [ ] Connection drops after max failed auth attempts (e.g., 3 bad tokens = close connection)

### 5. Concurrency & State Integrity
- [ ] Database uses optimistic locking (version column) or row-level locks for ORDER updates
- [ ] Concurrent ACTION requests for same order are serialized (only first succeeds)
- [ ] Second ACTION on same order returns CONFIRMATION with `success: false` + clear reason
- [ ] No race conditions in state transitions (Received → Preparing → Ready, etc.)

### 6. Error Handling & Information Disclosure
- [ ] Error messages don't leak internal system details (no stack traces in client responses)
- [ ] Log errors with full context server-side; return generic message to client
- [ ] 500 errors logged with request ID for debugging without exposing details
- [ ] No SQL injection vectors (use prepared statements / parameterized queries)

### 7. WebSocket Message Integrity
- [ ] All messages are JSON; schema validated on receive
- [ ] MESSAGE_TYPE field is required and whitelisted (no injection of fake types)
- [ ] Idempotency: requestId in ACTION allows duplicate-detection (same requestId = same effect)
- [ ] Timestamp validation: reject messages older than 30 seconds (replay attack prevention)

### 8. Broadcast & Data Leakage
- [ ] ORDER_UPDATE broadcasts only include order data user has access to (no cross-location orders)
- [ ] STATE_SYNC on reconnect returns only orders for current user's location/permission scope
- [ ] No order data exposed in ERROR or CONFIRMATION responses (except requested orderId)
- [ ] Network inspection can't reveal auth token (token only in handshake, not in individual messages)

### 9. Connection Management & Session Security
- [ ] Each WebSocket session is tied to authenticated user/session (not anonymous)
- [ ] Session timeout: WS connection closed if no activity for 30 minutes
- [ ] Explicit logout: DELETE /auth/logout also closes any open WebSocket connections
- [ ] No session fixation: new WebSocket requires valid auth token on handshake

### 10. Monitoring & Audit Trail
- [ ] All order state changes logged with: timestamp, orderId, old status, new status, user who triggered
- [ ] Suspicious activity logged: repeated RATE_LIMIT errors, bad auth attempts, validation failures
- [ ] Logs retained for 30 days (compliance requirement TBD)
- [ ] No order data in HTTP access logs (only in application logs with controlled access)

### 11. Dependencies & Third-Party Code
- [ ] Review `package.json` for outdated or vulnerable packages (npm audit)
- [ ] Check for known vulnerabilities in core dependencies (ws, react, typescript)
- [ ] Confirm all third-party auth/crypto libraries are standard (no custom crypto)

### 12. Deployment & Infrastructure
- [ ] WSS (secure WebSocket) enforced in production (WSS://, not WS://)
- [ ] TLS 1.2+ enforced; disable SSLv3, TLS 1.0, 1.1
- [ ] CORS origin whitelist configured on backend (allow only kitchen domain, not *)
- [ ] API keys / credentials injected via environment variables, not committed to git

---

## Audit Results

### Summary
- **Status:** Pending
- **Reviewer:** [To be filled by security_engineer]
- **Date:** [To be filled]
- **Recommendation:** [CLEARED FOR PRODUCTION / CONDITIONAL / BLOCKED]

### Findings

| Check ID | Check | Result | Notes |
|----------|-------|--------|-------|
| 1.1 | Auth token validation in WS handshake | ⏳ PENDING | |
| 1.2 | Reject unauthenticated connections | ⏳ PENDING | |
| 1.3 | `transitioned_by` audit logging | ⏳ PENDING | |
| 1.4 | Authorization checks | ⏳ PENDING | |
| 2.1 | Frontend input validation | ⏳ PENDING | |
| 2.2 | Backend re-validation | ⏳ PENDING | |
| 3.1 | No token logging | ⏳ PENDING | |
| 3.2 | Env variables for secrets | ⏳ PENDING | |
| 3.3 | No hardcoded secrets | ⏳ PENDING | |
| 3.4 | WSS in production | ⏳ PENDING | |
| 4.1 | Per-session rate limiting | ⏳ PENDING | |
| 4.2 | Global rate limiting | ⏳ PENDING | |
| 5.1 | Database locking strategy | ⏳ PENDING | |
| 5.2 | Concurrent action serialization | ⏳ PENDING | |
| 6.1 | Safe error messages | ⏳ PENDING | |
| 6.2 | Server-side error logging | ⏳ PENDING | |
| 6.3 | No SQL injection | ⏳ PENDING | |
| 7.1 | JSON schema validation | ⏳ PENDING | |
| 7.2 | Message type whitelisting | ⏳ PENDING | |
| 7.3 | Idempotency via requestId | ⏳ PENDING | |
| 7.4 | Timestamp validation | ⏳ PENDING | |
| 8.1 | Data scoping in broadcasts | ⏳ PENDING | |
| 8.2 | STATE_SYNC scope | ⏳ PENDING | |
| 8.3 | No data in error responses | ⏳ PENDING | |
| 9.1 | Session binding | ⏳ PENDING | |
| 9.2 | Session timeout | ⏳ PENDING | |
| 9.3 | Logout closes WS | ⏳ PENDING | |
| 9.4 | No session fixation | ⏳ PENDING | |
| 10.1 | Order audit trail logging | ⏳ PENDING | |
| 10.2 | Suspicious activity logging | ⏳ PENDING | |
| 10.3 | Log retention policy | ⏳ PENDING | |
| 10.4 | Log access controls | ⏳ PENDING | |
| 11.1 | Dependency audit (npm) | ⏳ PENDING | |
| 11.2 | Known CVEs check | ⏳ PENDING | |
| 11.3 | Standard crypto libraries | ⏳ PENDING | |
| 12.1 | WSS enforcement | ⏳ PENDING | |
| 12.2 | TLS 1.2+ enforcement | ⏳ PENDING | |
| 12.3 | CORS whitelist | ⏳ PENDING | |
| 12.4 | Env variable secrets | ⏳ PENDING | |

### Critical Findings
(To be filled by reviewer)

### High-Severity Findings
(To be filled by reviewer)

### Medium/Low Findings
(To be filled by reviewer)

---

## Sign-Off

**Reviewer Name:** ___________________  
**Role:** Security Engineer  
**Date:** ___________________  
**Signature:** ___________________  

**Recommendation:**
- [ ] ✅ CLEARED FOR PRODUCTION — All checks passed; no blockers
- [ ] ⚠️ CONDITIONAL — Minor findings logged as tech debt; production-ready with mitigation plan
- [ ] 🚫 BLOCKED — Critical findings must be fixed before deployment

---

## Reference

- **Architecture Document:** `ARCHITECTURE.md` (Security section)
- **Core Files Audited:**
  - `src/hooks/ws-client.ts`
  - `src/store/order-store.ts`
  - `src/components/Kanban.tsx`
  - `src/types/index.ts`
