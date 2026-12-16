import { Op } from '../operations';
import {
    createBinder,
    generateGroupByClause,
    generateWhereClause,
    quoteIdent,
} from '../utils/query-utils';

const generateCount = (model, where, as = 'count', groupBy) => {
    const whereOptions = model.paranoid
        ? { ...where, deletedAt: { [Op.IS]: null } }
        : where;

    const binder = createBinder();
    const whereClause = generateWhereClause(
        model.modelName,
        whereOptions,
        binder,
    );
    const groupByClause = generateGroupByClause(model.modelName, groupBy);

    return {
        sql: `SELECT COUNT(*) AS ${quoteIdent(as)} FROM ${quoteIdent(model.modelName)}${whereClause}${groupByClause};`,
        params: binder.params,
    };
};

export default generateCount;
