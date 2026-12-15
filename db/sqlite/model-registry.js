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
    };

    methods.addMethods(sqlite.models[model], sqlite);
    logger.log('defined', model);

    return sqlite.models[model];
}
