export const getPrimaryKey = model =>
    Object.entries(model.attributes).find(
        ([, attribute]) => attribute.primaryKey,
    )?.[0] || 'id';

/**
 * Columns selected for an included model when the caller gives no `attributes`:
 * primary key + declared attributes + foreign keys from its belongsTo associations.
 */
export const getDefaultAttributes = model => {
    const names = new Set([getPrimaryKey(model)]);

    for (const name of Object.keys(model.attributes ?? {})) names.add(name);

    for (const association of Object.values(model.associations ?? {})) {
        if (association.associationType === 'belongsTo') {
            names.add(association.foreignKey);
        }
    }

    return [...names];
};

export const getConflictColumns = attributes =>
    Object.keys(attributes).filter(
        key => attributes[key].primaryKey || attributes[key].unique,
    );
