export const getForeignKeyName = (model, options = {}) =>
    typeof options.foreignKey === 'string'
        ? options.foreignKey
        : options.foreignKey?.name || `${model.modelName.toLowerCase()}Id`;

export const getAlias = (model, options = {}) =>
    options.as || model.modelName.toLowerCase();

export const getTargetModel = (sqlite, target) => {
    const modelName = typeof target === 'string' ? target : target?.modelName;

    const model = sqlite.models[modelName];

    if (!model) {
        throw new Error(`Invalid target model: ${target}`);
    }

    return model;
};

/**
 * Finds an association on `sourceModel` by alias ("items") or, failing that, by
 * target model name ("OrderItems") when that is unambiguous.
 */
export const resolveAssociation = (sourceModel, ref) => {
    const associations = sourceModel.associations ?? {};

    if (associations[ref]) return associations[ref];

    const matches = Object.values(associations).filter(
        association => association.target.modelName === ref,
    );

    if (matches.length === 1) return matches[0];

    const available = Object.keys(associations).join(', ') || 'none';

    if (matches.length > 1) {
        throw new Error(
            `"${ref}" matches several associations on "${sourceModel.modelName}" (${matches
                .map(match => match.as)
                .join(', ')}): include it by alias`,
        );
    }

    throw new Error(
        `Association "${ref}" not found on "${sourceModel.modelName}" (available: ${available})`,
    );
};

export const isSingleAssociation = type =>
    type === 'belongsTo' || type === 'hasOne';

export const isMultiAssociation = type =>
    type === 'hasMany' || type === 'belongsToMany';
