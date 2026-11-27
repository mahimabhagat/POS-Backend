# POS Backend

A multi-tenant POS backend built using NestJS, TypeScript, PostgreSQL, TypeORM and Redis.

The application supports multiple merchants, and each merchant can have multiple stores. Products are managed at the merchant level, while inventory is maintained separately for each store. Store users can manage stock and create sales based on their assigned access.

## Tech Stack

- NestJS and TypeScript
- PostgreSQL
- TypeORM
- Redis
- JWT Authentication
- Jest and Supertest

## Project Setup

### Prerequisites



- Node.js 20+
- PostgreSQL 13+
- Redis (optional – without it, products are read directly from PostgreSQL)

### 1. Database Setup

Create the database user and databases in PostgreSQL:

```sql
CREATE USER pos WITH PASSWORD 'pos';

CREATE DATABASE pos OWNER pos;

CREATE DATABASE pos_test OWNER pos;
```

The `pos_test` database is used for end-to-end testing.

### 2. Install Dependencies

```bash
npm install
```

Create your environment file:

```bash
cp .env.example .env
```

Update the database and Redis configurations in `.env` according to your local setup.

### 3. Run Migrations and Seed Data

```bash
npm run migration:run
npm run seed
```

### 4. Start the Application

```bash
npm run start:dev
```

The API will be available at:

`http://localhost:3000/api`

## Test Accounts

The seed script creates two merchants:

- Bean There Coffee – Store 1 (Downtown) and Store 2 (Uptown)
- Burger Barn – Store 3 (Main Street)

All test accounts use the password:

`Password123!`

| Email | Role | Store |
|---|---|---|
| admin@merchant-a.test | MERCHANT_ADMIN | All Bean There Coffee stores |
| manager.store1@merchant-a.test | STORE_MANAGER | Store 1 |
| cashier.store1@merchant-a.test | CASHIER | Store 1 |
| cashier.store2@merchant-a.test | CASHIER | Store 2 |
| admin@merchant-b.test | MERCHANT_ADMIN | All Burger Barn stores |
| cashier.store3@merchant-b.test | CASHIER | Store 3 |

A Postman collection is also included in the `postman/` directory. Start with the Auth folder to generate the access tokens.

## API Endpoints

All endpoints are under `/api`. Except for login, the endpoints require a valid JWT access token.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/login` | Login |
| GET | `/auth/me` | Get logged-in user |
| GET | `/stores` | Get accessible stores |
| GET | `/products` | List products |
| GET | `/products/:id` | Get product details |
| POST | `/products` | Create product |
| PATCH | `/products/:id` | Update product |
| GET | `/stores/:storeId/inventory` | View store inventory |
| PUT | `/stores/:storeId/inventory/:productId` | Set stock quantity |
| POST | `/stores/:storeId/inventory/:productId/adjustments` | Adjust stock |
| POST | `/stores/:storeId/sales` | Create a sale |
| GET | `/stores/:storeId/sales` | List store sales |
| GET | `/stores/:storeId/sales/:saleId` | Get sale details |

Product creation and updates are restricted to merchant admins. Inventory updates are available to admins and store managers.

Creating a sale requires an `Idempotency-Key` header.

### Sale Request Example

```json
{
  "items": [
    {
      "productId": "40000000-0000-4000-8000-000000000002",
      "quantity": 2
    }
  ],
  "payment": {
    "method": "CARD",
    "token": "tok_success"
  }
}
```

The client doesn't send product prices. Prices are fetched from the database, so the server is responsible for calculating the final amount. If a request includes a price field, it is rejected with 400.

### Sale Responses

| Status | Meaning |
|---|---|
| 201 | Sale completed |
| 200 | Replay of an earlier request with the same key (response has the `Idempotent-Replayed: true` header) |
| 402 | Payment declined – the sale is saved as FAILED and the stock is released |
| 409 | Not enough stock, or the original request with this key is still being processed |
| 422 | Idempotency key reused with a different cart |

All errors use the same format:

```json
{ "statusCode": 409, "code": "INSUFFICIENT_STOCK", "message": "...", "details": {}, "path": "...", "timestamp": "..." }
```

### Payment Scenarios

The mock payment provider supports both success and failure responses.

- `tok_fail` – card payment is declined
- Any other token (for example `tok_success`), or a `CASH` payment – payment succeeds

The `MOCK_PAYMENT_OUTCOME` environment variable can also be set to `SUCCESS` or `FAILED` to force every payment to that result.

## Project Structure

```text
src/
├── auth/          # Login and JWT authentication
├── users/         # User entity and repository
├── tenancy/       # Merchants, stores and access control
├── products/      # Product management and caching
├── inventory/     # Store-level inventory
├── sales/         # Sales processing and idempotency
├── payments/      # Payment abstraction and mock provider
├── cache/         # Redis and in-memory cache
├── common/        # Guards, decorators and error handling
├── config/        # Environment config and validation
└── database/      # Migrations, data source and seed data

test/              # End-to-end tests
postman/           # Postman collection
```

Each entity lives inside its own feature module (for example `products/product.entity.ts`).

I have kept the same structure across the modules:

**Controller → Service → Repository**

Controllers handle incoming requests, services contain the business logic, and repositories handle database queries. This keeps database operations separate from the business logic and makes the code easier to maintain and test.

## Database Design

I used PostgreSQL with TypeORM. The database schema is created through migrations instead of relying on TypeORM's `synchronize` option.

Some important decisions in the schema:

- All monetary values are stored as integer cents to avoid decimal precision issues.
- Products belong to merchants and can be used across their stores.
- Inventory is maintained separately for each store.
- The inventory table uses `(store_id, product_id)` as its primary key.
- A database check constraint prevents inventory quantities from becoming negative.
- Composite foreign keys help ensure that products, users, inventory and sale items belong to the correct merchant.
- Sale items store the product name, SKU and price at the time of sale. This keeps old sale records unchanged even if product details are updated later.
- The sales table has a unique constraint on `(store_id, idempotency_key)` to prevent duplicate sales.

## Multi-Tenant Access

Tenant isolation is handled through JWT authentication and a `StoreAccessGuard`.

The merchant ID, store ID and role are taken from the authenticated token. They are not accepted directly from the request body.

The guard checks whether the user has permission to access the requested store.

- Merchant admins can access all stores belonging to their merchant.
- Store managers and cashiers can access only the one store they are assigned to.
- Access to another merchant's store returns 404.
- Access to an unassigned store within the same merchant returns 403.

Repository queries also include merchant and store filters wherever required.

This ensures that changing a store ID or product ID in the request cannot be used to access another merchant's data.

## Sales and Inventory Handling

One of the important parts of this application is handling multiple sales at the same time without allowing stock to go below zero.

I used PostgreSQL transactions and conditional inventory updates for this.

For example, consider a product with only 5 units available. If two POS terminals try to sell 3 units each, both requests should not succeed.

The inventory update uses a conditional SQL query:

```sql
UPDATE inventory
SET quantity = quantity - $n
WHERE store_id = $s
  AND product_id = $p
  AND quantity >= $n
RETURNING quantity;
```

If no row is returned, it means there isn't enough stock and the sale is rejected.

PostgreSQL handles concurrent updates using row-level locking. When one transaction updates the stock, another transaction waits and checks the condition again after the first transaction commits.

I also merge duplicate product lines and sort products by ID before updating inventory. This helps avoid deadlocks when two sales contain the same products in different orders.

### Sale Processing Flow

I separated sale processing into three stages:

1. **Reserve inventory:** Create a pending sale and reserve the required stock in a database transaction.
2. **Process payment:** Call the payment provider after the inventory transaction is completed.
3. **Complete the sale:** If payment succeeds, mark the sale as completed. If payment fails, mark it as failed and restore the reserved stock.

I chose this approach so that database locks are not held while waiting for an external payment provider.

## Idempotency

POS terminals can retry requests when they don't receive a response because of network issues. Without idempotency, the same customer could accidentally create multiple sales.

To handle this, every sale request must include an `Idempotency-Key` header.

The key is stored in the sales table and has a unique constraint per store.

The behaviour is:

- First request: Process the sale normally.
- Same key and same request: Return the previously stored result.
- Same key with a different cart: Return 422.
- Request still being processed: Return 409.
- Previously failed payment: Return the same failed result without charging again.

I also store a SHA-256 hash of the cart and payment method to check whether the same key is being reused with different request data.

The sale ID is passed to the payment provider as a reference so that the provider can also identify duplicate payment attempts.

I kept idempotency in PostgreSQL rather than Redis because the idempotency record and sale need to remain consistent.

## Payment Integration

The sales service only depends on a `PaymentProvider` interface, and a mock provider is used to simulate successful and declined payments. A real payment gateway can be added later as a new provider without changing the sales logic.

## Redis Caching

I used Redis to cache the product listing because this is a frequently accessed operation.

The implementation uses cache-aside:

- Check Redis first.
- If the data is available, return the cached result.
- Otherwise, fetch products from PostgreSQL and store the result in Redis.
- Cache entries expire after 5 minutes.
- Product cache is cleared whenever a product is created or updated.

The cache is separated by merchant so that one merchant never receives another merchant's cached products.

If Redis is unavailable, the application falls back to PostgreSQL. Inventory and sale prices are not cached because they need to use the latest database values.

## Running Tests

Unit tests:

```bash
npm test
```

End-to-end tests:

```bash
npm run test:e2e
```

Run both:

```bash
npm run test:all
```

The end-to-end tests use the separate `pos_test` database. Migrations run once at the start, and the seed data is reset before each test, so the development database is not affected.

Some of the scenarios covered include:

- Successful sale.
- Failed payment and stock restoration.
- Insufficient inventory.
- Cross-tenant access rejection.
- Duplicate sale requests.
- Reusing an idempotency key with a different cart.
- Concurrent sales against the same inventory.
- Store-level access restrictions and role checks.

I used a real PostgreSQL database for the concurrency tests because I wanted to test actual database locking and constraints rather than relying only on mocked repositories.
