# React Native SQLite ORM

A small, Sequelize-inspired ORM for React Native / Expo, built on `expo-sqlite`.

- Models, timestamps and soft deletes
- Associations with **nested eager loading** (`include`) that needs no manual aliasing
- Parameterized queries (values are never concatenated into SQL)
- Atomic migrations and seeders
- Re-entrant transactions
- React context integration (`DbProvider` / `useDb`)

> **How to read this document.** Every statement about behavior here was checked against the code. Where the library has a sharp edge, it is called out under **Gotcha**, and everything known is collected in [Known limitations](#known-limitations).

---

# Table of contents

1. [Installation](#installation)
2. [Quick start](#quick-start)
3. [Defining models](#defining-models)
4. [Associations](#associations)
5. [Querying](#querying)
6. [Includes (eager loading)](#includes-eager-loading)
7. [Transactions and raw SQL](#transactions-and-raw-sql)
8. [Migrations and seeders](#migrations-and-seeders)
9. [CLI](#cli)
10. [React integration](#react-integration)
11. [Security model](#security-model)
12. [Known limitations](#known-limitations)
13. [Troubleshooting](#troubleshooting)

---

# Installation

```bash
npm install https://github.com/JohnOuzounis/React-Native-SQLite.git
npx expo install expo-sqlite
```

or in `package.json`:

```json
{
    "dependencies": {
        "react-native-sqlite": "git+https://github.com/JohnOuzounis/React-Native-SQLite.git"
    }
}
```

Requirements: a React Native / Expo app with `expo-sqlite`. UUID primary keys additionally use `uuid` and `react-native-get-random-values` (installed as dependencies).

The package root exports `createSqlite`, `DbProvider` and `useDb`.

---

# Quick start

```javascript
import { createSqlite } from 'react-native-sqlite';

const sqlite = createSqlite();
const { datatypes } = sqlite;

// models can be defined before or after connect()
const Customer = sqlite.define(
    'Customers',
    {
        id: { type: datatypes.INTEGER, primaryKey: true, autoIncrement: true },
        name: { type: datatypes.STRING, allowNull: false },
        email: { type: datatypes.STRING, allowNull: false, unique: true },
    },
    { timestamps: false },
);

const Order = sqlite.define(
    'Orders',
    {
        id: { type: datatypes.INTEGER, primaryKey: true, autoIncrement: true },
        customerId: { type: datatypes.INTEGER },
        total: { type: datatypes.INTEGER, defaultValue: 0 },
    },
    { timestamps: false },
);

Customer.hasMany('Orders', { foreignKey: 'customerId', as: 'orders' });
Order.belongsTo('Customers', { foreignKey: 'customerId', as: 'customer' });

await sqlite.connect('shop.db'); // opens the file, enables WAL + foreign_keys
await sqlite.sync(); // CREATE TABLE IF NOT EXISTS for every model

const ann = await Customer.create({ name: 'Ann', email: 'ann@example.com' });
await Order.create({ customerId: ann.id, total: 25 });

const orders = await Order.findAll({ include: ['customer'] });
// [{ id: 1, customerId: 1, total: 25, customer: { id: 1, name: 'Ann', email: 'ann@example.com' } }]
```

> **Gotcha.** The **model name is the table name**, verbatim: no pluralization and no case conversion. `define('Customers')` creates the table `Customers`, and `sqlite.models.Customers` is the model. Calling `define` again with an existing name returns the _first_ model and ignores the new attributes.

Models are also reachable as `sqlite.models.<ModelName>`.

---

# Defining models

```javascript
const User = sqlite.define('Users', attributes, options);
```

## Column options

| Option          | Effect                                                                 |
| --------------- | ---------------------------------------------------------------------- |
| `type`          | One of `sqlite.datatypes.*`                                            |
| `primaryKey`    | `PRIMARY KEY`                                                          |
| `autoIncrement` | `AUTOINCREMENT` (only emitted for `INTEGER`)                           |
| `allowNull`     | `false` adds `NOT NULL`                                                |
| `unique`        | `UNIQUE`                                                               |
| `check`         | Array of allowed values, emitted as `CHECK (col IN (...))` (see below) |
| `defaultValue`  | **Raw SQL expression** emitted as `DEFAULT (<value>)`                  |

If no attribute is a primary key and none is called `id`, an `id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL` column is added.

```javascript
sqlite.define('Orders', {
    status: {
        type: sqlite.datatypes.STRING,
        check: ['WAITING', 'COMPLETE'],
        defaultValue: "'WAITING'", // note the inner quotes
    },
});
```

> **Gotcha: `defaultValue` is raw SQL.** Numbers work as-is (`defaultValue: 0`). **Strings need their own quotes** (`"'WAITING'"`); an unquoted `defaultValue: 'new'` produces `DEFAULT (new)` and `sync()` fails with `default value of column [...] is not constant`. For timestamps use `sqlite.fn('NOW')` (see [Functions](#aggregate-and-sql-functions)).

## Data types

| Type      | SQLite column | What you get back when reading                                                      |
| --------- | ------------- | ----------------------------------------------------------------------------------- |
| `STRING`  | `TEXT`        | string                                                                              |
| `INTEGER` | `INTEGER`     | number                                                                              |
| `FLOAT`   | `REAL`        | number                                                                              |
| `BOOLEAN` | `BOOLEAN`     | **number** (`1` / `0`); `true`/`false` are accepted on write                        |
| `DATE`    | `TEXT`        | **string** (`'2026-01-02 03:04:05.678'`, UTC); `Date` objects are accepted on write |
| `UUID`    | `TEXT`        | string; as a primary key a v4 UUID is generated when you omit it                    |

There is no `TEXT` datatype (`sqlite.datatypes.TEXT` is `undefined`); use `STRING`. Values are **not coerced on read**: booleans come back as `1`/`0` and dates as strings.

## Model options

| Option       | Default | Effect                                                                                             |
| ------------ | ------- | -------------------------------------------------------------------------------------------------- |
| `timestamps` | `true`  | Adds `createdAt` / `updatedAt` (`DEFAULT (DATETIME('now'))`, `NOT NULL`), maintained automatically |
| `paranoid`   | `false` | Adds `deletedAt` and turns `destroy()` into a soft delete                                          |
| `localtime`  | `false` | Database-generated timestamps use `'localtime'` instead of UTC                                     |

- Timestamp columns are added to `model.attributes` and to the table **when `sync()` creates the table**. `sync()` never alters an existing table, so a table created without them keeps lacking them.
- `updatedAt` is refreshed by `update()` and `upsert()`.
- `localtime` only affects stamps generated by SQLite (`createdAt`, `updatedAt`). JavaScript `Date` values are always written in UTC, so mixing the two in one column is inconsistent; prefer UTC everywhere.

### Soft deletes (`paranoid: true`)

`destroy()` sets `deletedAt`. Soft-deleted rows are then **excluded from `findAll`, `findOne`, `findByPk`, `count`, `update` and from includes**. There is no `restore()` and no `force` option: to hard-delete or restore, use raw SQL (`sqlite.run`).

### Model hooks

Models support lifecycle hooks that execute automatically around CRUD operations. Hooks are registered directly on the model using shortcut methods.

````javascript
const User = sqlite.define('Users', {
    name: { type: sqlite.datatypes.STRING, allowNull: false },
});

// Before a record is inserted
User.beforeCreate(async (instance, options) => {
    console.log('Before creating:', instance);
});

// After a record is inserted
User.afterCreate(async (instance, options) => {
    console.log('After creating:', instance);
});

// Before a record is updated
User.beforeUpdate(async (data, options) => {
    console.log('Before updating:', data);
});

// After a record is updated
User.afterUpdate(async (instance, options) => {
    console.log('After updating:', instance);
});

// Before a record is destroyed
User.beforeDestroy(async (options) => {
    console.log('Before destroying');
});

// After a record is destroyed
User.afterDestroy(async (instance, options) => {
    console.log('After destroying:', instance);
});
````

## Synchronizing

```javascript
await sqlite.sync();
````

Runs `CREATE TABLE IF NOT EXISTS` for every defined model, inside one transaction. It is meant for prototypes and tests; **use [migrations](#migrations-and-seeders) for anything you ship**, because `sync()` cannot change an existing table and does not know about columns added later.

---

# Associations

```javascript
Order.belongsTo('Customers', { foreignKey: 'customerId', as: 'customer' });
Customer.hasMany('Orders', { foreignKey: 'customerId', as: 'orders' });
Customer.hasOne('Profiles', { foreignKey: 'customerId', as: 'profile' });
```

The target may be a model name or a model object.

| Call                              | Foreign key lives on | Join condition                    | Included as            |
| --------------------------------- | -------------------- | --------------------------------- | ---------------------- |
| `A.belongsTo(B)`                  | `A`                  | `A.<fk> = B.<pk>`                 | single object / `null` |
| `A.hasOne(B)`                     | `B`                  | `A.<pk> = B.<fk>`                 | single object / `null` |
| `A.hasMany(B)`                    | `B`                  | `A.<pk> = B.<fk>`                 | array (`[]` if none)   |
| `A.belongsToMany(B, { through })` | the through model    | via the through model (see below) | via the through alias  |

Options: `foreignKey` (string, or `{ name }`), `as` (alias), `onDelete`/`onUpdate` are **not** used yet.

- **Alias.** Defaults to the lowercased target model name (`'Customers'` → `customers`). Set `as` to get readable result keys (`customer`, `items`). The alias is what you pass to `include` and the key under which results are nested. Two associations with the same alias on one model throw.
- **Default foreign key name** is `<lowercased model name>Id`: `belongsTo('Customers')` expects `customersId`, `hasMany` from `Customers` expects `customersId` on the target. In practice, **always pass `foreignKey`**.

> **Gotcha: associations describe joins only.** They do **not** add the foreign key column to the model's attributes and do **not** create a `FOREIGN KEY` constraint. Declare the column yourself (`customerId: { type: INTEGER }`) if you rely on `sync()`, or create it in a migration. A migration column's `references: { model, key }` option is currently ignored, so the database does not enforce referential integrity (see [limitations](#known-limitations)).

## belongsToMany

```javascript
User.belongsToMany('Roles', {
    through: 'UserRoles', // must already be defined with sqlite.define
    foreignKey: 'userId', // column on UserRoles pointing at User
    otherKey: 'roleId', //   column on UserRoles pointing at Role
});
```

`through` is required, must already be a defined model, and is **not** created for you. The call registers `hasMany` from both sides to the through model (aliases `userroles` unless you pass `throughAs` / `inverseThroughAs`) and `belongsTo` from the through model back to both. There is **no direct `User → Roles` association yet**, so you include through the junction:

```javascript
await User.findAll({
    include: [{ association: 'userroles', include: ['roles'] }],
});
// [{ id: 1, ..., userroles: [{ id: 1, userId: 1, roleId: 1, roles: { id: 1, label: 'admin' } }] }]
```

---

# Querying

## CRUD reference

| Method                     | Returns                                               |
| -------------------------- | ----------------------------------------------------- |
| `create(data)`             | the inserted row (via `RETURNING *`)                  |
| `bulkCreate(rows)`         | nothing                                               |
| `findAll(options)`         | array of rows                                         |
| `findOne(options)`         | first row or `null`                                   |
| `findByPk(pk, options)`    | row or `null`                                         |
| `findAndCountAll(options)` | array of rows, each with a `count` column (see below) |
| `count({ where })`         | number                                                |
| `update(data, { where })`  | the **first** updated row, or `null` if none matched  |
| `upsert(data)`             | nothing                                               |
| `destroy({ where })`       | nothing                                               |
| `drop()`                   | nothing (`DROP TABLE IF EXISTS`)                      |

```javascript
await Customer.create({ name: 'Ann', email: 'ann@example.com' });
await Customer.bulkCreate([
    { name: 'Bo', email: 'bo@example.com' },
    { name: 'Cy', email: 'cy@example.com' },
]);

await Customer.findAll({ where: { name: 'Ann' } });
await Customer.findOne({ where: { id: 1 } });
await Customer.findByPk(1);

await Customer.update({ name: 'Anna' }, { where: { id: 1 } });
await Customer.upsert({ id: 1, name: 'Anna' }); // ON CONFLICT on the primary key / unique columns you pass
await Customer.destroy({ where: { id: 1 } });
```

Details that matter:

- **`undefined` means "not provided".** In `create`, `bulkCreate`, `update` and `upsert` keys whose value is `undefined` are skipped. In **`where`, `undefined` throws** (`Undefined value in where for "id"`), so `destroy({ where: { id: undefined } })` can never silently match everything.
- `update` with nothing to change throws; `update` skips soft-deleted rows.
- `upsert` conflicts on the primary key / unique columns among the keys you pass; with nothing left to update it uses `DO NOTHING`.
- Your input objects are never mutated.
- `bulkCreate` groups consecutive rows with the same columns into multi-row `INSERT`s (max 900 bound values per statement) and runs the batch in a transaction; row order is preserved. Rows may have different columns.

## `where`

```javascript
await Product.findAll({
    where: {
        name: 'Pen', //                          name = ?
        id: [1, 2, 3], //                        id IN (?, ?, ?)
        deletedBy: null, //                      deletedBy IS NULL
        price: { [Op.GT]: 5, [Op.LT]: 50 }, //   price > ? AND price < ?
        [Op.OR]: [{ stock: 0 }, { price: { [Op.GTE]: 100 } }],
    },
});
```

| Operator (`sqlite.Op`) | SQL               | Notes                                                 |
| ---------------------- | ----------------- | ----------------------------------------------------- |
| `EQ` / `NE`            | `=` / `!=`        | with `null` they become `IS NULL` / `IS NOT NULL`     |
| `GT` `GTE` `LT` `LTE`  | `>` `>=` `<` `<=` |                                                       |
| `IN` / `NOT_IN`        | `IN` / `NOT IN`   | require an array                                      |
| `IS`                   | `IS`              | `{ [Op.IS]: null }`                                   |
| `OR` / `AND`           | grouping          | as **keys**, with a non-empty array of sub-conditions |

Several operators on one column are combined with `AND`. Unknown operators, `IN` without an array and empty `OR`/`AND` arrays throw. `Date` values are bound as UTC strings.

## `attributes`, `order`, `limit`, `offset`

```javascript
await Customer.findAll({
    attributes: ['name', ['email', 'mail']], // [column, alias] renames
    order: [['name', 'DESC']], //               direction is whitelisted to ASC / DESC
    limit: 10,
    offset: 20, //                              offset without limit works
});
```

```sql
-- attributes: ['name', ['email', 'mail']]
SELECT name, email AS `mail` FROM `Customers`;
```

- With no `attributes`, `SELECT *` is used. With `attributes`, you get **exactly** those keys back (no hidden extras).
- `limit` and `offset` are validated as non-negative integers and bound. `limit: 0` is treated as "no limit".
- `order` is `[[column, 'ASC' | 'DESC'], ...]`; columns are qualified with the model's table.
- `findAll` has **no `group` option**. Use `sqlite.query()` for `GROUP BY`.

## Aggregate and SQL functions

```javascript
await Product.findAll({
    attributes: [[sqlite.fn('AVG', 'price'), 'avgPrice']],
});
// [{ avgPrice: 4.5 }]
```

`sqlite.fn(name, ...args)` supports `NOW`, `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`, `UPPER`, `LOWER`, `LENGTH`, `DATE`, `TIME`, `STRFTIME`. `sqlite.fn('NOW')` returns the string `DATETIME('now')` (and `fn('NOW', "'localtime'")` adds the modifier), which is how you set a SQL default:

```javascript
createdAt: { type: sqlite.datatypes.DATE, defaultValue: sqlite.fn('NOW') }
```

Arguments are inlined into the SQL text, so they must be trusted column names or literals ([Security model](#security-model)).

## Counting

```javascript
await Order.count({ where: { customerId: 1 } }); // -> 2

const rows = await Order.findAndCountAll({
    where: { total: { [Op.GT]: 5 } },
    limit: 2,
    order: [['id', 'ASC']],
});
// [{ id: 1, ..., count: 5 }, { id: 3, ..., count: 5 }]   count = total matches, ignoring limit/offset
```

`findAndCountAll` uses a window function (`COUNT(*) OVER ()`), so the total rides along on every row; **if the page is empty (offset past the end) you get `[]` and therefore no count**. `count()` (and `findAndCountAll`) accept `as` (name of the count column) and `groupBy`, but `count()` returns a single number, so with `groupBy` it returns only the **first group's** count.

---

# Includes (eager loading)

Pass association names; the library joins, namespaces every column internally and returns nested objects. **You never name tables, list attributes or rename ids.**

```javascript
const orders = await Order.findAll({
    include: ['customer', { association: 'items', include: ['product'] }],
});
```

```javascript
[
    {
        id: 1,
        customerId: 1,
        total: 25,
        customer: { id: 1, name: 'Ann', email: 'ann@example.com' },
        items: [
            {
                id: 1,
                orderId: 1,
                productId: 3,
                quantity: 2,
                product: { id: 3, name: 'Pen', price: 3 },
            },
            {
                id: 2,
                orderId: 1,
                productId: 4,
                quantity: 1,
                product: { id: 4, name: 'Ink', price: 9 },
            },
        ],
    },
    { id: 2, customerId: null, total: 40, customer: null, items: [] },
];
```

## Include forms

| Form                                               | Meaning                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------- |
| `'items'`                                          | by association alias; a target model name also works if unambiguous |
| `OrderItem`                                        | a model object                                                      |
| `{ association: 'items', ...options }`             | with options                                                        |
| `{ model: 'OrderItems', as: 'items', ...options }` | legacy form, still supported                                        |

Options: `attributes`, `required`, `type` (`'INNER'` / `'LEFT'`), `on`, `include` (nested).

```javascript
Order.findAll({
    include: [
        {
            association: 'items',
            required: true, //                          INNER JOIN: only orders that have items
            attributes: ['quantity', ['unitPrice', 'price']],
            include: [{ association: 'product', attributes: ['name'] }],
        },
    ],
});
```

## Rules and defaults

- **Default attributes** of an included model: its primary key, its declared attributes, and the foreign keys of its `belongsTo` associations. Pass `attributes` to choose columns: plain names, `[column, alias]` renames, or expressions.
- **Root attributes.** Without `attributes` the root selects all its columns. With `attributes`, only those keys are returned; the primary key is still used internally for grouping but **never leaks** into the result.
- **Join type is `LEFT` by default**, so parents without children are kept (`items: []` for `hasMany`, `null` for `belongsTo` / `hasOne`). Use `required: true` for `INNER`.
- **Soft-deleted children** (`paranoid` models) are excluded from includes.
- **Pagination counts parents.** With a `hasMany` include, `limit` / `offset` / `findOne` page the **parent rows** (in a subquery) and then join their children, so a parent never comes back with only some of its children.
- Join aliases are derived from the path (`items`, `items__product`), so the same association may appear at several depths and aliases never collide with the root table. An alias equal to the root table name throws and asks you to set `as`.
- Errors name the problem: unknown aliases list what is available; an ambiguous model name lists the aliases to choose from; including the same association twice throws.
- Legacy references such as `['Customers.id', 'customerId']` inside `attributes` are rewritten to the join alias, so existing code keeps working. New code should use plain names.
- `on: [leftColumn, rightColumn]` overrides the join condition.

> **Limitations of includes.** No `where` inside an include (filter the root, or use `required` with a root `where`). `findAndCountAll` accepts `include` only as a **filter** (use `required: true`) and does not nest rows; its count is over joined rows, so do not combine it with a `hasMany` include. There is no direct many-to-many include ([belongsToMany](#belongstomany)).

---

# Transactions and raw SQL

```javascript
await sqlite.transaction(async () => {
    const order = await Order.create({ customerId: 1, total: 10 });
    await Item.bulkCreate([{ orderId: order.id, quantity: 1 }]);
    // throwing here rolls everything back
});
```

- Runs on the **main connection** (`withTransactionAsync`); everything issued through models or `sqlite.query/run/exec` inside the callback is part of it.
- **Re-entrant:** a nested `sqlite.transaction()` joins the outer one instead of failing. `bulkCreate`, `sync`, `migrate` and `seed` use this internally.
- The callback's return value is returned.

> **Gotcha: no isolation.** Because there is a single connection, unrelated async code that runs _while_ a transaction is open also runs inside it (and is rolled back with it). Keep transactions short and await them; do not start background queries during one.

Raw SQL (values should always go through parameters):

```javascript
await sqlite.query('SELECT status, COUNT(*) AS n FROM Orders GROUP BY status'); // rows
await sqlite.query('SELECT * FROM Orders WHERE total > ?', [10]);
await sqlite.run('DELETE FROM Orders WHERE id = ?', [1]); // expo-sqlite run result
await sqlite.exec('PRAGMA user_version = 3'); // multiple statements, no parameters
```

`sqlite.instance` is the underlying `expo-sqlite` database if you need anything else.

---

# Migrations and seeders

```javascript
const createCustomers = {
    name: '001-create-customers',
    up: async (queryInterface, sqlite) => {
        await queryInterface.createTable('Customers', {
            id: {
                type: sqlite.datatypes.INTEGER,
                primaryKey: true,
                autoIncrement: true,
                allowNull: false,
            },
            name: { type: sqlite.datatypes.STRING, allowNull: false },
        });
    },
    down: async queryInterface => {
        await queryInterface.dropTable('Customers');
    },
};

await sqlite.migrate([createCustomers]); //     apply everything not applied yet
await sqlite.migrateUndo([createCustomers]); // revert everything that was applied
```

Seeders have the same shape (`name`, `up`, `down`) and use `sqlite.seed(seeders)` / `sqlite.seedUndo(seeders)`.

How it behaves:

| Aspect      | Behavior                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order       | `up` runs in ascending `name` order, `down` in descending order. Prefix names with a number (`001-...`).                                                      |
| Uniqueness  | Names must be unique within a run; duplicates throw before anything executes.                                                                                 |
| Tracking    | Applied names are stored in the `Migrations` / `Seeders` tables. Already-applied tasks are skipped.                                                           |
| Atomicity   | A `migrate` / `seed` call is **one transaction** (SQLite DDL is transactional). If any task throws, **the whole call is rolled back**, including bookkeeping. |
| Undo scope  | `migrateUndo(list)` reverts **every applied task in the list**, newest first. There is no "undo last"; pass only what you want reverted.                      |
| Your arrays | Never reordered or mutated.                                                                                                                                   |

## `queryInterface`

| Method                                                          | Status                                                                                              |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `createTable(name, attributes)`                                 | ✅ `CREATE TABLE IF NOT EXISTS`, same column options as models                                      |
| `dropTable(name)`                                               | ✅                                                                                                  |
| `addColumn(table, column, attributes)`                          | ✅ subject to SQLite's `ADD COLUMN` rules (no `PRIMARY KEY` / `UNIQUE`; `NOT NULL` needs a default) |
| `dropColumn(table, column)`                                     | ✅ needs SQLite 3.35+ (bundled with current `expo-sqlite`)                                          |
| `renameTable(name, newName)`                                    | ✅                                                                                                  |
| `renameColumn(table, column, newName)`                          | ✅                                                                                                  |
| `bulkCreate(table, rows)`                                       | ✅ same batching as `Model.bulkCreate`; joins the running migration/seed transaction                |
| `bulkDestroy(table, { where })`                                 | ✅ (the name is `bulkDestroy`, not `bulkDelete`)                                                    |
| `updateColumn`, `addConstraint`, `dropConstraint`, `bulkUpdate` | ❌ throw `Not implemented yet!`                                                                     |

Workaround for the unsupported schema changes: create the new table with the changed column, copy the rows (`queryInterface.bulkCreate` or `sqlite.exec('INSERT INTO new SELECT ...')`), drop the old table, rename the new one.

## Recommended startup

```javascript
// db/connectToDb.js
import { sqlite } from './database';
import migrations from '../migrations';
import seeders from '../seeders';

const RESET_DB = __DEV__ && process.env.EXPO_PUBLIC_RESET_DB === 'true'; // opt-in, dev only

const run = async () => {
    await sqlite.connect(process.env.EXPO_PUBLIC_DB_NAME);

    if (RESET_DB) {
        await sqlite.seedUndo(seeders);
        await sqlite.migrateUndo(migrations);
    }

    await sqlite.migrate(migrations);
    if (__DEV__) await sqlite.seed(seeders); // demo data: development only
    await sqlite.sync(); // creates tables for models that have no migration yet
    return sqlite;
};

let pending = null;
export const connectToDb = () =>
    (pending ??= run().catch(e => ((pending = null), Promise.reject(e))));
```

`connectToDb` is idempotent (StrictMode and remounts share one connection) and rejects on failure so `DbProvider` can surface the error. Never run `migrateUndo` on every launch: it drops your data.

---

# CLI

The package ships three generators. Run them from your **project root**, because all paths resolve against the current working directory. They need Node 20.19+ or 22.12+.

| Command                                 | Creates                 | Default folder |
| --------------------------------------- | ----------------------- | -------------- |
| `npx sqlite-model <ModelName>`          | `<ModelName>.js`        | `models/`      |
| `npx sqlite-migration <migration-name>` | `<timestamp>-<name>.js` | `migrations/`  |
| `npx sqlite-seeder <seeder-name>`       | `<timestamp>-<name>.js` | `seeders/`     |

```bash
npx sqlite-model Users
npx sqlite-migration create-users
npx sqlite-seeder add-users
```

Missing folders are created, and an existing file is never overwritten. The timestamp is UTC (`YYYYMMDDHHmmss`).

## `sqlite.conf`

To change the output folders, add `config/sqlite.conf` to your project root. The content is JSON:

```json
{
    "paths": {
        "models": "src/db/models",
        "migrations": "src/db/migrations",
        "seeders": "src/db/seeders"
    }
}
```

Every key is optional; omitted ones use the defaults above.

## Using the generated files

The generators only create files; you wire them in yourself.

- **Migrations and seeders** are default exports. Import each one and add it to the array you pass to `sqlite.migrate()` / `sqlite.seed()`.
- **Models** export a factory. Call it, then run `associate()` once all related models are defined:

```javascript
import defineUsers from './models/Users';

const Users = defineUsers(sqlite, sqlite.datatypes, sqlite.models);
Users.associate();
```

- **Edit the templates before use.** A new model has `id` (UUID) and `name` (unique) columns. A new migration always calls `createTable` with `id`, `createdAt` and `updatedAt`, so add your other columns (including `name`), or replace the body for changes such as adding a column.
- The migration's table name comes from its name: a leading `create-`, `add-` or `remove-` is dropped and the rest is capitalized (`create-order-items` → `OrderItems`). Make it match your model name.

---

# React integration

```javascript
import { DbProvider, useDb } from 'react-native-sqlite';
import { connectToDb } from './db/connectToDb';

export default function App() {
    return (
        <DbProvider createDatabase={connectToDb} fallback={Loader}>
            <Orders />
        </DbProvider>
    );
}

function Orders() {
    const sqlite = useDb(); // the instance returned by createDatabase
    const [orders, setOrders] = useState([]);

    useEffect(() => {
        sqlite.models.Orders.findAll({ include: ['customer'] }).then(setOrders);
    }, [sqlite]);

    return null;
}
```

- `createDatabase` must return a promise of the connected instance. It is called once on mount.
- `fallback` may be an element (`<Loading />`) or a component/function (called with `{ message: 'Loading...' }`).
- If `createDatabase` rejects, the error is **thrown during render** so your error boundary shows it (the app does not hang on a loader).
- `useDb()` outside a `DbProvider` throws.

A common pattern is a module singleton (`export const sqlite = createSqlite()`) with models defined at module level; `define` does not need an open connection.

---

# Security model

| Part of a query                                                                   | Treatment                                                                |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Values: `where`, `create`/`update`/`upsert`/`bulkCreate` data, `LIMIT`, `OFFSET`  | **Bound parameters**, never concatenated                                 |
| Table and column names in `where`, `order`, `groupBy`, inserts, updates           | Backtick-quoted and escaped, so a hostile key is an error, not injection |
| `order` direction                                                                 | Whitelisted to `ASC` / `DESC`                                            |
| `limit` / `offset`                                                                | Must be non-negative integers                                            |
| `attributes` (expressions), `include` `attributes`/`on`, `sqlite.fn()` arguments  | **Trusted developer input**, inlined into SQL                            |
| Model / migration definitions (DDL: column names, types, `defaultValue`, `check`) | **Trusted developer input**                                              |
| `sqlite.query` / `run` / `exec` raw SQL                                           | Yours to parameterize                                                    |

Rule of thumb: anything that comes from a user must only ever appear as a **value** (inside `where`, in data objects, as `limit`). Do not build `attributes`, include options, `fn()` arguments or raw SQL strings from user input.

---

# Known limitations

| Area                  | Limitation                                                                                                                                         | Workaround                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| DDL identifiers       | `CREATE` / `ALTER` do not quote table or column names, so SQL reserved words (`order`, `group`, `when`, `key`, ...) break `sync()` / `createTable` | Avoid reserved words as table or column names            |
| Foreign keys          | Migration `references` is ignored and associations add no `FOREIGN KEY` constraint, so `foreign_keys = ON` enforces nothing today                  | Declare the column yourself; add constraints via raw SQL |
| Associations          | No direct many-to-many association; `onDelete` / `onUpdate` unused                                                                                 | Include through the junction model                       |
| Includes              | No `where` inside an include; `findAndCountAll` does not nest includes                                                                             | Filter on the root, or use `required: true`              |
| `findAll`             | No `group` option                                                                                                                                  | `sqlite.query()`                                         |
| `count`               | With `groupBy` returns only the first group                                                                                                        | `sqlite.query()`                                         |
| Soft delete           | No restore / force delete                                                                                                                          | `sqlite.run('UPDATE ... SET deletedAt = NULL ...')`      |
| Defaults              | `defaultValue` is raw SQL (strings need inner quotes)                                                                                              | `"'text'"`                                               |
| Types                 | No coercion on read (booleans are `1`/`0`, dates are strings)                                                                                      | Convert in your app                                      |
| `sync()`              | Never alters existing tables                                                                                                                       | Migrations                                               |
| Models                | Redefining a name returns the first model; the table name equals the model name                                                                    | Define each model once                                   |
| Schema changes        | `updateColumn`, `addConstraint`, `dropConstraint`, `bulkUpdate` not implemented                                                                    | Copy-table workaround above                              |
| Defaults for includes | Default attributes come from the model definition, not from the live table                                                                         | Pass `attributes` for columns the model does not declare |
| `limit: 0`            | Treated as no limit                                                                                                                                | Do not rely on it                                        |

---

# Troubleshooting

| Message                                                            | Cause and fix                                                                                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `default value of column [x] is not constant`                      | A string `defaultValue` without inner quotes. Use `"'text'"`.                                                                                          |
| `near "when": syntax error` (or another keyword) during `sync()`   | Reserved word used as a column/table name; DDL does not quote identifiers.                                                                             |
| `Association "x" not found on "Orders" (available: ...)`           | Wrong alias; use one of the listed aliases, or set `as` on the association.                                                                            |
| `"Customers" matches several associations ... include it by alias` | The model has two associations to the same target; include by alias.                                                                                   |
| `Undefined value in where for "id"`                                | A `where` value is `undefined` (often a missing variable). Fix the caller; this is deliberate.                                                         |
| `no such column: updatedAt` / `createdAt`                          | The model has `timestamps: true` (default) but the table was created without those columns. Use `timestamps: false` or add the columns in a migration. |
| `Association alias "x" collides with table "..."`                  | An include alias equals the root table name; give the association an `as`.                                                                             |
| `Duplicate migration name: ...`                                    | Two migrations/seeders share a `name`.                                                                                                                 |
| `useDb must be used within a DbProvider`                           | A component using `useDb` is rendered outside the provider.                                                                                            |
| `Invalid target model: X`                                          | The association target (or `through`) is not defined yet; define it before associating.                                                                |

---

# License

MIT
