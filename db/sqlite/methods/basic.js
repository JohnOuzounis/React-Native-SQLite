import logger from '../logger/logger';
import builder from '../queryBuilder';

const count = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const { where, as = 'count', groupBy } = options;

    const { sql, params: binds } = builder.count(model, where, as, groupBy);
    logger.log(sql, binds);
    const result = await sqlite.instance?.getAllAsync(sql, binds);

    return result?.[0]?.[as] || 0;
};

export default { count };
