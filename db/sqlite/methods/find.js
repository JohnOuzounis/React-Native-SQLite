import logger from '../logger/logger';
import builder from '../queryBuilder';
import { getGroupedResults } from '../utils/result-utils';
import { getPrimaryKey } from '../utils/model-utils';

const findAll = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const { sql, params: binds } = builder.select(model, options, sqlite);
    logger.log(sql, binds);

    const results = await sqlite.instance.getAllAsync(sql, binds);
    const groupedResults = getGroupedResults(results, model, options, sqlite);

    return groupedResults;
};

const findByPk = async params => {
    const { model, args, sqlite } = params;
    const [pk, options = {}] = args;

    const sourceKey = getPrimaryKey(model);

    // don't mutate the caller's options object
    const queryOptions = { ...options, where: { [sourceKey]: pk } };
    const { sql, params: binds } = builder.select(model, queryOptions, sqlite);
    logger.log(sql, binds);

    const result = await sqlite.instance.getAllAsync(sql, binds);
    const groupedResults = getGroupedResults(
        result,
        model,
        queryOptions,
        sqlite,
    );

    const row = groupedResults[0] || null;
    return row;
};

const findOne = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const { sql, params: binds } = builder.select(
        model,
        { ...options, limit: 1 },
        sqlite,
    );
    logger.log(sql, binds);

    const result = await sqlite.instance.getAllAsync(sql, binds);
    const groupedResults = getGroupedResults(result, model, options, sqlite);

    const row = groupedResults[0] || null;
    return row;
};

const findAndCountAll = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const { sql, params: binds } = builder.selectCount(model, options, sqlite);
    logger.log(sql, binds);

    return await sqlite.instance.getAllAsync(sql, binds);
};

export default { findAll, findByPk, findOne, findAndCountAll };
