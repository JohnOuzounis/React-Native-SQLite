export const query = (instance, sql, params = []) =>
    instance?.getAllAsync(sql, params);

export const run = (instance, sql, params = []) =>
    instance?.runAsync(sql, params);

export const exec = (instance, sql) => instance?.execAsync(sql);

// transactions live on SQLiteORM#transaction (re-entrant, main connection)
