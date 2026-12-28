-- Indexes for the admin list queries (admin-list-loading, part C)

-- Walks list: _count.tickets per walk
CREATE INDEX "Ticket_walkId_idx" ON "Ticket"("walkId");

-- Requests list: ORDER BY "createdAt" DESC
CREATE INDEX "Request_createdAt_idx" ON "Request"("createdAt");

-- Users list: ORDER BY "createdAt" DESC
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");

-- Purchase history: WHERE "userId" ORDER BY "createdAt" DESC
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");
