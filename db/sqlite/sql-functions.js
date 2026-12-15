// sql-functions.js

const supportedFunctions = {
    NOW: {
        sql: 'DATETIME',
        args: ["'now'"],
    },
    COUNT: 'COUNT',
    SUM: 'SUM',
    AVG: 'AVG',
    MAX: 'MAX',
    MIN: 'MIN',
    UPPER: 'UPPER',
    LOWER: 'LOWER',
    LENGTH: 'LENGTH',
    DATE: 'DATE',
    TIME: 'TIME',
    STRFTIME: 'STRFTIME',
};

export function fn(funcName, ...args) {
    const upperName = funcName.toUpperCase();
    const funcConfig = supportedFunctions[upperName];

    if (!funcConfig) {
        throw new Error(`Unsupported SQL function: ${funcName}`);
    }

    // Handle functions with predefined arguments (like NOW)
    if (typeof funcConfig === 'object') {
        const combinedArgs = [...funcConfig.args, ...args];
        return `${funcConfig.sql}(${combinedArgs.join(', ')})`;
    }

    // Handle normal functions
    if (args.length === 0) {
        return `${funcConfig}()`;
    }

    return `${funcConfig}(${args.join(', ')})`;
}
