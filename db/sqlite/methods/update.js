import logger from '../logger/logger';
import builder from '../queryBuilder';

const update = async params => {
    const { model, args, sqlite } = params;
    const [data = {}, options = {}] = args;

    // RETURNING gives back the rows that were actually updated
    // (the paranoid filter is already part of the UPDATE's WHERE).
    const updateQuery = builder
        .update(model, data, options, sqlite)
        .replace(/;\s*$/, '');
    const query = `${updateQuery} RETURNING *;`;
    logger.log(query);

    const result = await sqlite.instance.getAllAsync(query);
    return result[0] || null;
};

const upsert = async params => {
    const { model, args, sqlite } = params;
    const [data = {}, options = {}] = args;
    const upsertQuery = builder.upsert(model, data, options, sqlite);
    logger.log(upsertQuery);

    await sqlite.instance.execAsync(`${upsertQuery}`);
};

export default { update, upsert };
