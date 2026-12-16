import logger from '../logger/logger';
import builder from '../queryBuilder';

const destroy = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const { sql, params: binds } = builder.delete(model, options, sqlite);
    logger.log(sql, binds);

    await sqlite.instance.runAsync(sql, binds);
};

const drop = async params => {
    const { model, sqlite } = params;
    const dropQuery = builder.drop(model);
    logger.log(dropQuery);

    await sqlite.instance.execAsync(`${dropQuery}`);
};

export default { destroy, drop };
