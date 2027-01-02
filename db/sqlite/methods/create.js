import logger from '../logger/logger';
import builder from '../queryBuilder/index';
import { runStatements } from '../database-client';
import { runHooks } from '../task-runner';
import { attachHelpers } from './helpers';

async function init(params) {
    const { model, sqlite } = params;
    const createQuery = builder.create(model, sqlite);
    logger.log(createQuery);

    await sqlite.instance.execAsync(`${createQuery}`);
}

async function create(params) {
    const { model, args, sqlite } = params;
    const [data = {}, options = {}] = args;

    return sqlite.transaction(async () => {
        await runHooks(model, 'beforeCreate', data, options);

        const { sql, params: binds } = builder.insert(model, data, sqlite);
        const query = `${sql.replace(/;\s*$/, '')} RETURNING *;`;

        logger.log(query, binds);

        const result = await sqlite.instance.getAllAsync(query, binds);
        const instance = result[0] || null;

        if (instance) {
            await runHooks(model, 'afterCreate', instance, options);
        }

        return attachHelpers(model, instance);
    });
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
