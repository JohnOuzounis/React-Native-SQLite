import {
    getTargetModel,
    getAlias,
    getForeignKeyName,
} from '../utils/association-utils';
import { getPrimaryKey } from '../utils/model-utils';
import { addGetter, readKey } from './helpers';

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

        const foreignKey =
            associationType === 'belongsTo'
                ? getForeignKeyName(targetModel, options)
                : getForeignKeyName(model, options);

        const referenceKey =
            associationType === 'belongsTo'
                ? getPrimaryKey(targetModel)
                : getPrimaryKey(model);

        registerAssociation(
            model,
            getAlias(targetModel, options),
            associationType,
            targetModel,
            foreignKey,
            referenceKey,
        );

        const isBelongsTo = associationType === 'belongsTo';
        const single = associationType !== 'hasMany';
        // the column read on the source row, and the one matched on the target
        const localKey = isBelongsTo ? foreignKey : referenceKey;
        const remoteKey = isBelongsTo ? referenceKey : foreignKey;

        addGetter(model, getAlias(targetModel, options), async (source, query = {}) => {
            const id = await readKey(model, source, localKey);
            if (id == null) return single ? null : [];

            return targetModel[single ? 'findOne' : 'findAll']({
                ...query,
                where: { ...query.where, [remoteKey]: id },
            });
        });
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

    const sourceForeignKey =
        options.foreignKey || `${model.modelName.toLowerCase()}Id`;

    const targetForeignKey =
        options.otherKey || `${targetModel.modelName.toLowerCase()}Id`;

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

    // Source -> Target helper. Deliberately not registered as an association:
    // that would change how `include` resolves and make some aliases collide.
    addGetter(model, options.as || targetModel.modelName, async (source, query = {}) => {
        const sourceId = await readKey(model, source, getPrimaryKey(model));
        if (sourceId == null) return [];

        const links = await throughModel.findAll({
            where: { [sourceForeignKey]: sourceId },
        });
        const targetIds = links
            .map(link => link[targetForeignKey])
            .filter(id => id != null);
        if (targetIds.length === 0) return [];

        return targetModel.findAll({
            ...query,
            where: { ...query.where, [getPrimaryKey(targetModel)]: targetIds },
        });
    });
};

export default { belongsTo, hasOne, hasMany, belongsToMany };
