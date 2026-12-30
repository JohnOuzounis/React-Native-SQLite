import methods from './methods';
import logger from './logger/logger';

export function defineModel(sqlite, model, attributes, options = {}) {
    if (sqlite.models[model]) return sqlite.models[model];

    sqlite.models[model] = {
        attributes: attributes,
        modelName: model,
        associations: {},
        timestamps: options?.timestamps ?? true,
        localtime: options?.localtime ?? false,
        paranoid: options?.paranoid ?? false,

        hooks: {
            beforeCreate: [],
            afterCreate: [],
            beforeUpdate: [],
            afterUpdate: [],
            beforeDestroy: [],
            afterDestroy: [],
        },
    };

    Object.entries(options?.hooks ?? {}).forEach(([hookName, callback]) => {
        if (sqlite.models[model].hooks[hookName]) {
            sqlite.models[model].hooks[hookName].push(callback);
        }
    });

    methods.addMethods(sqlite.models[model], sqlite);
    logger.log('defined', model);

    return sqlite.models[model];
}
