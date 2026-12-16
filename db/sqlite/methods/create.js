import logger from '../logger/logger';
import builder from '../queryBuilder/index';
import { runStatements } from '../database-client';

async function init(params) {
    const { model, sqlite } = params;
    const createQuery = builder.create(model, sqlite);
    logger.log(createQuery);

    await sqlite.instance.execAsync(`${createQuery}`);
}

async function create(params) {
    const { model, args, sqlite } = params;
    const [data = {}] = args;

    // RETURNING makes insert + read a single atomic statement
    const { sql, params: binds } = builder.insert(model, data, sqlite);
    const query = `${sql.replace(/;\s*$/, '')} RETURNING *;`;
    logger.log(query, binds);

    const result = await sqlite.instance.getAllAsync(query, binds);
    return result[0] || null;
}

async function bulkCreate(params) {
    const { model, args, sqlite } = params;
    const [data = []] = args;
    if (data.length === 0) return;

    const statements = builder.bulkInsert(model, data, sqlite);
    logger.log(
        `bulkCreate: ${data.length} rows in ${statements.length} statement(s)`,
    );

    await sqlite.transaction(() => runStatements(sqlite.instance, statements));
}

export default { init, create, bulkCreate };
