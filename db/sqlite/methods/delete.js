import logger from '../logger/logger';
import builder from '../queryBuilder';
import { runHooks } from '../task-runner';

const destroy = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;

    return sqlite.transaction(async () => {
        await runHooks(model, 'beforeDestroy', options);

        const { sql, params: binds } = builder.delete(model, options, sqlite);

        // RETURNING allows us to retrieve affected rows.
        const query = `${sql.replace(/;\s*$/, '')} RETURNING *;`;

        logger.log(query, binds);

        const result = await sqlite.instance.getAllAsync(query, binds);

        const instances = result ?? [];

        for (const instance of instances) {
            await runHooks(model, 'afterDestroy', instance, options);
        }

        return instances.length;
    });
};

const drop = async params => {
    const { model, sqlite } = params;
    const dropQuery = builder.drop(model);
    logger.log(dropQuery);

    await sqlite.instance.execAsync(`${dropQuery}`);
};

export default { destroy, drop };
