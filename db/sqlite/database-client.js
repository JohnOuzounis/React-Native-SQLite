export const query = (instance, sql, params = []) =>
    instance?.getAllAsync(sql, params);

export const run = (instance, sql, params = []) =>
    instance?.runAsync(sql, params);

export const exec = (instance, sql) => instance?.execAsync(sql);

// Runs [{ sql, params }, ...] in order. Call inside sqlite.transaction().
export const runStatements = async (instance, statements) => {
    for (const { sql, params } of statements) {
        await instance.runAsync(sql, params);
    }
};

// transactions live on SQLiteORM#transaction (re-entrant, main connection)
