import createInterface from './queryInterface';
import logger from './logger/logger';

const assertUniqueNames = (items, kind) => {
    const seen = new Set();
    for (const { name } of items) {
        if (seen.has(name)) throw new Error(`Duplicate ${kind} name: ${name}`);
        seen.add(name);
    }
};

// Shared runner for migrate / migrateUndo / seed / seedUndo.
export const runTasks = async (sqlite, { items, tracker, kind, direction }) => {
    if (!items) return;

    assertUniqueNames(items, kind);

    const sign = direction === 'up' ? 1 : -1;
    // copy before sorting: never mutate the caller's array
    const ordered = [...items].sort(
        (a, b) => sign * a.name.localeCompare(b.name),
    );
    const queryInterface = createInterface(sqlite);

    await sqlite.transaction(async () => {
        try {
            logger.log(`Running ${direction} ${kind}s...`);
            logger.active = false;

            const applied = new Set(
                (await tracker.findAll()).map(row => row.name),
            );

            for (const item of ordered) {
                const isApplied = applied.has(item.name);
                if (direction === 'up' ? isApplied : !isApplied) continue;

                await item[direction](queryInterface, sqlite);

                if (direction === 'up') {
                    await tracker.create({ name: item.name });
                } else {
                    await tracker.destroy({ where: { name: item.name } });
                }

                logger.active = true;
                logger.log(item.name);
                logger.active = false;
            }

            logger.active = true;
            logger.log(`${kind} ${direction} successful!`);
        } catch (error) {
            logger.active = true;
            logger.log(`Error running ${kind}s`);
            throw error;
        } finally {
            logger.active = true;
        }
    });
};
