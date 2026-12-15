import logger from '../logger/logger';
import builder from '../queryBuilder/index';

async function init(params) {
    const { model, sqlite } = params;
    const createQuery = builder.create(model, sqlite);
    logger.log(createQuery);

    await sqlite.instance.execAsync(`${createQuery}`);
}

async function create(params) {
    const { model, args, sqlite } = params;
    const [data = {}] = args;

    // RETURNING makes insert + read a single atomic statement
    // (no separate last_insert_rowid() lookup that other writes can interleave with)
    const insertQuery = builder
        .insert(model, data, sqlite)
        .replace(/;\s*$/, '');
    const query = `${insertQuery} RETURNING *;`;
    logger.log(query);

    const result = await sqlite.instance.getAllAsync(query);
    return result[0] || null;
}

async function bulkCreate(params) {
    const { model, args, sqlite } = params;
    const [data = []] = args;
    if (data.length === 0) return;

    const insertQuery = data
        .map(entry => builder.insert(model, entry, sqlite))
        .join(' ');
    logger.log(insertQuery);

    await sqlite.transaction(async () => {
        await sqlite.instance.execAsync(`${insertQuery}`);
    });
}

export default { init, create, bulkCreate };
