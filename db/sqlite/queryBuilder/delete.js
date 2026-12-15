import { generateWhereClause } from '../utils/query-utils';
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

    const whereClause = generateWhereClause(model.modelName, where);
    const deleteQuery = `DELETE FROM ${model.modelName}${whereClause};`;

    return deleteQuery;
};

export default generateDelete;
