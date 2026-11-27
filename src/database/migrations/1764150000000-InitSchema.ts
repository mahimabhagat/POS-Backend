import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitSchema1764150000000 implements MigrationInterface {
  name = 'InitSchema1764150000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);

    await q.query(`CREATE TYPE user_role AS ENUM ('MERCHANT_ADMIN', 'STORE_MANAGER', 'CASHIER')`);
    await q.query(`CREATE TYPE sale_status AS ENUM ('PENDING', 'COMPLETED', 'FAILED')`);
    await q.query(`CREATE TYPE payment_status AS ENUM ('SUCCEEDED', 'FAILED')`);

    await q.query(`
      CREATE TABLE merchants (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name        varchar(200) NOT NULL,
        currency    char(3)      NOT NULL DEFAULT 'USD',
        created_at  timestamptz  NOT NULL DEFAULT now()
      )`);

    await q.query(`
      CREATE TABLE stores (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id  uuid         NOT NULL REFERENCES merchants (id) ON DELETE RESTRICT,
        code         varchar(50)  NOT NULL,
        name         varchar(200) NOT NULL,
        created_at   timestamptz  NOT NULL DEFAULT now(),
        CONSTRAINT uq_stores_merchant_code UNIQUE (merchant_id, code),
        -- Target for composite tenant FKs below.
        CONSTRAINT uq_stores_id_merchant UNIQUE (id, merchant_id)
      )`);

    await q.query(`
      CREATE TABLE users (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id    uuid         NOT NULL REFERENCES merchants (id) ON DELETE RESTRICT,
        store_id       uuid         NULL,
        email          varchar(320) NOT NULL,
        password_hash  varchar(100) NOT NULL,
        role           user_role    NOT NULL,
        is_active      boolean      NOT NULL DEFAULT true,
        created_at     timestamptz  NOT NULL DEFAULT now(),
        -- A user's store must belong to the user's merchant.
        CONSTRAINT fk_users_store_same_merchant
          FOREIGN KEY (store_id, merchant_id) REFERENCES stores (id, merchant_id),
        -- Admins are merchant-wide; everyone else is bound to exactly one store.
        CONSTRAINT chk_users_store_scope CHECK (
          (role = 'MERCHANT_ADMIN' AND store_id IS NULL) OR
          (role <> 'MERCHANT_ADMIN' AND store_id IS NOT NULL)
        )
      )`);
    await q.query(`CREATE UNIQUE INDEX uq_users_email ON users (lower(email))`);
    await q.query(`CREATE INDEX idx_users_merchant ON users (merchant_id)`);

    await q.query(`
      CREATE TABLE products (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id  uuid         NOT NULL REFERENCES merchants (id) ON DELETE RESTRICT,
        sku          varchar(64)  NOT NULL,
        name         varchar(200) NOT NULL,
        price_cents  integer      NOT NULL,
        is_active    boolean      NOT NULL DEFAULT true,
        created_at   timestamptz  NOT NULL DEFAULT now(),
        updated_at   timestamptz  NOT NULL DEFAULT now(),
        CONSTRAINT chk_products_price_non_negative CHECK (price_cents >= 0),
        -- Also serves merchant-scoped catalogue lookups (leading merchant_id column).
        CONSTRAINT uq_products_merchant_sku UNIQUE (merchant_id, sku),
        CONSTRAINT uq_products_id_merchant UNIQUE (id, merchant_id)
      )`);

    await q.query(`
      CREATE TABLE inventory (
        store_id     uuid        NOT NULL,
        product_id   uuid        NOT NULL,
        merchant_id  uuid        NOT NULL,
        quantity     integer     NOT NULL DEFAULT 0,
        updated_at   timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_inventory PRIMARY KEY (store_id, product_id),
        CONSTRAINT chk_inventory_quantity_non_negative CHECK (quantity >= 0),
        CONSTRAINT fk_inventory_store
          FOREIGN KEY (store_id, merchant_id) REFERENCES stores (id, merchant_id) ON DELETE CASCADE,
        CONSTRAINT fk_inventory_product
          FOREIGN KEY (product_id, merchant_id) REFERENCES products (id, merchant_id) ON DELETE CASCADE
      )`);
    await q.query(`CREATE INDEX idx_inventory_product ON inventory (product_id)`);

    await q.query(`
      CREATE TABLE sales (
        id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id      uuid         NOT NULL,
        store_id         uuid         NOT NULL,
        cashier_id       uuid         NOT NULL REFERENCES users (id),
        idempotency_key  varchar(128) NOT NULL,
        request_hash     char(64)     NOT NULL,
        status           sale_status  NOT NULL DEFAULT 'PENDING',
        currency         char(3)      NOT NULL,
        total_cents      integer      NOT NULL,
        failure_reason   varchar(500) NULL,
        created_at       timestamptz  NOT NULL DEFAULT now(),
        updated_at       timestamptz  NOT NULL DEFAULT now(),
        completed_at     timestamptz  NULL,
        CONSTRAINT chk_sales_total_non_negative CHECK (total_cents >= 0),
        CONSTRAINT chk_sales_completed_at CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
        CONSTRAINT fk_sales_store
          FOREIGN KEY (store_id, merchant_id) REFERENCES stores (id, merchant_id),
        CONSTRAINT uq_sales_store_idempotency_key UNIQUE (store_id, idempotency_key)
      )`);
    await q.query(`CREATE INDEX idx_sales_store_created ON sales (store_id, created_at DESC)`);
    await q.query(`CREATE INDEX idx_sales_merchant_created ON sales (merchant_id, created_at DESC)`);
    await q.query(`CREATE INDEX idx_sales_pending ON sales (created_at) WHERE status = 'PENDING'`);

    await q.query(`
      CREATE TABLE sale_items (
        id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sale_id           uuid         NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
        merchant_id       uuid         NOT NULL,
        product_id        uuid         NOT NULL,
        sku               varchar(64)  NOT NULL,
        product_name      varchar(200) NOT NULL,
        unit_price_cents  integer      NOT NULL,
        quantity          integer      NOT NULL,
        line_total_cents  integer      NOT NULL,
        CONSTRAINT chk_sale_items_quantity_positive CHECK (quantity > 0),
        CONSTRAINT chk_sale_items_price_non_negative CHECK (unit_price_cents >= 0),
        CONSTRAINT chk_sale_items_line_total CHECK (line_total_cents = unit_price_cents * quantity),
        CONSTRAINT fk_sale_items_product
          FOREIGN KEY (product_id, merchant_id) REFERENCES products (id, merchant_id),
        CONSTRAINT uq_sale_items_sale_product UNIQUE (sale_id, product_id)
      )`);
    await q.query(`CREATE INDEX idx_sale_items_product ON sale_items (product_id)`);

    await q.query(`
      CREATE TABLE payments (
        id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sale_id             uuid           NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
        provider            varchar(50)    NOT NULL,
        method              varchar(20)    NOT NULL,
        provider_reference  varchar(128)   NULL,
        amount_cents        integer        NOT NULL,
        currency            char(3)        NOT NULL,
        status              payment_status NOT NULL,
        failure_reason      varchar(500)   NULL,
        created_at          timestamptz    NOT NULL DEFAULT now(),
        CONSTRAINT chk_payments_amount_non_negative CHECK (amount_cents >= 0),
        CONSTRAINT uq_payments_sale UNIQUE (sale_id)
      )`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS payments`);
    await q.query(`DROP TABLE IF EXISTS sale_items`);
    await q.query(`DROP TABLE IF EXISTS sales`);
    await q.query(`DROP TABLE IF EXISTS inventory`);
    await q.query(`DROP TABLE IF EXISTS products`);
    await q.query(`DROP TABLE IF EXISTS users`);
    await q.query(`DROP TABLE IF EXISTS stores`);
    await q.query(`DROP TABLE IF EXISTS merchants`);
    await q.query(`DROP TYPE IF EXISTS payment_status`);
    await q.query(`DROP TYPE IF EXISTS sale_status`);
    await q.query(`DROP TYPE IF EXISTS user_role`);
  }
}
