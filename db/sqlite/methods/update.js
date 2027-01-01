import logger from '../logger/logger';
import builder from '../queryBuilder';
import { runHooks } from '../task-runner';
import { attachHelpers } from './helpers';

const update = async params => {
    const { model, args, sqlite } = params;
    const [data = {}, options = {}] = args;

    return sqlite.transaction(async () => {
        await runHooks(model, 'beforeUpdate', data, options);

        const { sql, params: binds } = builder.update(
            model,
            data,
            options,
            sqlite,
        );
        const query = `${sql.replace(/;\s*$/, '')} RETURNING *;`;

        logger.log(query, binds);

        const result = await sqlite.instance.getAllAsync(query, binds);

        const instances = result ?? [];

        for (const instance of instances) {
            await runHooks(model, 'afterUpdate', instance, options);
        }

        return attachHelpers(model, instances[0] || null);
    });
};

const upsert = async params => {
    const { model, args, sqlite } = params;
    const [data = {}, options = {}] = args;

    const { sql, params: binds } = builder.upsert(model, data, options, sqlite);
    logger.log(sql, binds);

    await sqlite.instance.runAsync(sql, binds);
};

export default { update, upsert };
