import logger from '../logger/logger';
import builder from '../queryBuilder';
import { hydrateResults } from '../utils/result-utils';
import { getPrimaryKey } from '../utils/model-utils';
import { attachHelpers } from './helpers';

const findAll = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const { sql, params: binds, plan } = builder.select(model, options);
    logger.log(sql, binds);

    const rows = await sqlite.instance.getAllAsync(sql, binds);
    const results = rows.map(row => attachHelpers(model, row));

    return hydrateResults(results, plan);
};

const findByPk = async params => {
    const { model, args, sqlite } = params;
    const [pk, options = {}] = args;

    const sourceKey = getPrimaryKey(model);

    // don't mutate the caller's options object
    const queryOptions = { ...options, where: { [sourceKey]: pk } };
    const { sql, params: binds, plan } = builder.select(model, queryOptions);
    logger.log(sql, binds);

    const rows = await sqlite.instance.getAllAsync(sql, binds);
    const result = hydrateResults(rows, plan)[0] || null;

    return attachHelpers(model, result);
};

const findOne = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const {
        sql,
        params: binds,
        plan,
    } = builder.select(model, {
        ...options,
        limit: 1,
    });
    logger.log(sql, binds);

    const rows = await sqlite.instance.getAllAsync(sql, binds);
    const result = hydrateResults(rows, plan)[0] || null;

    return attachHelpers(model, result);
};

const findAndCountAll = async params => {
    const { model, args, sqlite } = params;
    const [options = {}] = args;
    const { sql, params: binds } = builder.selectCount(model, options);
    logger.log(sql, binds);

    return await sqlite.instance.getAllAsync(sql, binds);
};

export default { findAll, findByPk, findOne, findAndCountAll };
