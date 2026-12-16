import { Op } from '../operations';
import {
    createBinder,
    generateColumns,
    generateIncludeClause,
    generateLimitOffsetClause,
    generateOrderByClause,
    generateWhereClause,
    quoteIdent,
} from '../utils/query-utils';

const generateSelect = (model, options = {}, sqlite) => {
    const { where, attributes, include, order, limit, offset } = options;

    const columns = generateColumns(attributes, include);

    const whereOptions = model.paranoid
        ? { ...where, deletedAt: { [Op.IS]: null } }
        : where;

    // build clauses in textual order so bound params line up with their `?`
    const binder = createBinder();
    const includeClause = generateIncludeClause(
        model.modelName,
        include,
        sqlite,
    );
    const whereClause = generateWhereClause(
        model.modelName,
        whereOptions,
        binder,
    );
    const orderbyClause = generateOrderByClause(model.modelName, order);
    const limitClause = generateLimitOffsetClause(limit, offset, binder);

    return {
        sql: `SELECT ${columns} FROM ${quoteIdent(model.modelName)}${includeClause}${whereClause}${orderbyClause}${limitClause};`,
        params: binder.params,
    };
};

export default generateSelect;
