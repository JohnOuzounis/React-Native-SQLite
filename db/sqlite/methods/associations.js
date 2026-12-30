import { getTargetModel, getAlias } from '../utils/association-utils';
import { getFkName, addGetter, readKey } from './helpers';
import { getPrimaryKey } from '../utils/model-utils';

const registerAssociation = (
    sourceModel,
    alias,
    associationType,
    targetModel,
    foreignKey,
    referenceKey,
) => {
    sourceModel.associations ??= {};

    if (sourceModel.associations[alias]) {
        throw new Error(
            `Association alias "${alias}" already exists on "${sourceModel.modelName}"`,
        );
    }

    sourceModel.associations[alias] = {
        as: alias,
        associationType,
        target: targetModel,
        foreignKey,
        referenceKey,
    };
};

const createAssociation =
    associationType =>
    ({ model, args, sqlite }) => {
        const [target, options = {}] = args;

        const targetModel = getTargetModel(sqlite, target);

        const isBelongsTo = associationType === 'belongsTo';
        const foreignKey = getFkName(
            isBelongsTo ? targetModel : model,
            options,
        );
        const referenceKey = getPrimaryKey(isBelongsTo ? targetModel : model);
        const alias = getAlias(targetModel, options);

        registerAssociation(
            model,
            alias,
            associationType,
            targetModel,
            foreignKey,
            referenceKey,
        );

        if (isBelongsTo) {
            model.attributes[foreignKey] ??= {
                type:
                    targetModel.attributes[referenceKey]?.type ||
                    sqlite.datatypes.INTEGER,
            };
            model.associations[alias].onDelete = options.onDelete || 'SET NULL';
        }

        if (isBelongsTo) {
            addGetter(model, alias, async (source, query = {}) => {
                const id = await readKey(model, source, foreignKey);

                if (id == null) return null;

                return targetModel.findOne({
                    ...query,
                    where: {
                        ...query.where,
                        [referenceKey]: id,
                    },
                });
            });
        } else {
            addGetter(model, alias, async (source, query = {}) => {
                const id = await readKey(model, source, getPrimaryKey(model));

                if (id == null) {
                    return associationType === 'hasOne' ? null : [];
                }

                const results = await targetModel.findAll({
                    ...query,
                    where: {
                        ...query.where,
                        [foreignKey]: id,
                    },
                });

                return associationType === 'hasOne'
                    ? results[0] || null
                    : results;
            });
        }
    };

export const belongsTo = createAssociation('belongsTo');
export const hasOne = createAssociation('hasOne');
export const hasMany = createAssociation('hasMany');

export const belongsToMany = ({ model, args, sqlite }) => {
    const [target, options = {}] = args;

    if (!options.through) {
        throw new Error(
            `belongsToMany("${target}") requires a "through" model`,
        );
    }

    const throughModel = getTargetModel(sqlite, options.through);
    const targetModel = getTargetModel(sqlite, target);

    // Both keys must be distinct, even when both models use "id".
    const sourceForeignKey = getFkName(model, options);

    const targetForeignKey = options.otherKey || getFkName(targetModel, {});

    // Source -> Through
    hasMany({
        model,
        sqlite,
        args: [
            throughModel,
            {
                as: options.throughAs || throughModel.modelName.toLowerCase(),
                foreignKey: sourceForeignKey,
            },
        ],
    });

    // Target -> Through
    hasMany({
        model: targetModel,
        sqlite,
        args: [
            throughModel,
            {
                as:
                    options.inverseThroughAs ||
                    throughModel.modelName.toLowerCase(),
                foreignKey: targetForeignKey,
            },
        ],
    });

    // Through -> Source
    belongsTo({
        model: throughModel,
        sqlite,
        args: [
            model,
            {
                foreignKey: sourceForeignKey,
            },
        ],
    });

    // Through -> Target
    belongsTo({
        model: throughModel,
        sqlite,
        args: [
            targetModel,
            {
                foreignKey: targetForeignKey,
            },
        ],
    });

    // Source -> Target (virtual association)
    registerAssociation(
        model,
        getAlias(targetModel, options),
        'belongsToMany',
        targetModel,
        sourceForeignKey,
        getPrimaryKey(targetModel),
    );

    // Target -> Source (inverse virtual association)
    registerAssociation(
        targetModel,
        options.inverseAs || model.modelName.toLowerCase(),
        'belongsToMany',
        model,
        targetForeignKey,
        getPrimaryKey(model),
    );

    // Source -> Target getter
    addGetter(model, options.as || target, async (source, query = {}) => {
        const sourceId = await readKey(model, source, getPrimaryKey(model));

        if (sourceId == null) return [];

        const throughRows = await throughModel.findAll({
            where: {
                [sourceForeignKey]: sourceId,
            },
        });

        const targetIds = throughRows.map(row => row[targetForeignKey]);

        if (!targetIds.length) return [];

        return targetModel.findAll({
            ...query,
            where: {
                ...query.where,
                [getPrimaryKey(targetModel)]: targetIds,
            },
        });
    });
};

export default { belongsTo, hasOne, hasMany, belongsToMany };
