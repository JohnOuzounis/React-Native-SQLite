import logger from '../logger/logger';
import builder from '../queryBuilder';

const update = async params => {
    const { model, args, sqlite } = params;
    const [data = {}, options = {}] = args;

    // RETURNING gives back the rows that were actually updated
    // (the paranoid filter is already part of the UPDATE's WHERE).
    const { sql, params: binds } = builder.update(model, data, options, sqlite);
    const query = `${sql.replace(/;\s*$/, '')} RETURNING *;`;
    logger.log(query, binds);

    const result = await sqlite.instance.getAllAsync(query, binds);
    return result[0] || null;
};

const upsert = async params => {
    const { model, args, sqlite } = params;
    const [data = {}, options = {}] = args;
    const { sql, params: binds } = builder.upsert(model, data, options, sqlite);
    logger.log(sql, binds);

    await sqlite.instance.runAsync(sql, binds);
};

export default { update, upsert };
