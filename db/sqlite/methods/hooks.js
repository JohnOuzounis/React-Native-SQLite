const addHook = async params => {
    const { model, args } = params;
    const [hookName, callback] = args;

    if (typeof hookName !== 'string') {
        throw new Error('Hook name must be a string');
    }

    if (typeof callback !== 'function') {
        throw new Error('Hook callback must be a function');
    }

    if (!model.hooks[hookName]) {
        model.hooks[hookName] = [];
    }

    model.hooks[hookName].push(callback);

    return model;
};

const removeHook = async params => {
    const { model, args } = params;
    const [hookName, callback] = args;

    if (!model.hooks[hookName]) return model;

    // Remove a specific callback
    if (callback) {
        model.hooks[hookName] = model.hooks[hookName].filter(
            hook => hook !== callback,
        );
    } else {
        // Remove all callbacks for this hook
        delete model.hooks[hookName];
    }

    return model;
};

const hookNames = [
    'beforeCreate',
    'afterCreate',
    'beforeUpdate',
    'afterUpdate',
    'beforeDestroy',
    'afterDestroy',
];

const shortcuts = {};

hookNames.forEach(hookName => {
    shortcuts[hookName] = async function (params) {
        const { model, args } = params;
        const [callback] = args;

        return addHook({
            model,
            args: [hookName, callback],
        });
    };
});

export default {
    addHook,
    removeHook,
    ...shortcuts,
};
