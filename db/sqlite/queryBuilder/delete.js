import {
    createBinder,
    generateWhereClause,
    quoteIdent,
} from '../utils/query-utils';
import generateUpdate from './update';

const generateDelete = (model, options = {}, sqlite) => {
    const { where } = options;

    if (model.paranoid) {
        // soft delete: generateUpdate also skips rows that are already deleted
        return generateUpdate(
            model,
            { deletedAt: new Date() },
            options,
            sqlite,
        );
    }

    const binder = createBinder();
    const whereClause = generateWhereClause(model.modelName, where, binder);

    return {
        sql: `DELETE FROM ${quoteIdent(model.modelName)}${whereClause};`,
        params: binder.params,
    };
};

export default generateDelete;
