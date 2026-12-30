import createInterface from './queryInterface';
import logger from './logger/logger';

const assertUniqueNames = (tasks, kind) => {
    const seen = new Set();
    for (const { name } of tasks) {
        if (seen.has(name)) throw new Error(`Duplicate ${kind} name: ${name}`);
        seen.add(name);
    }
};

export const runTasks = async ({
    sqlite,
    tasks,
    registry,
    direction,
    successMessage,
}) => {
    if (!tasks) return;

    const kind = registry.modelName.replace(/s$/i, '').toLowerCase();
    assertUniqueNames(tasks, kind);

    const queryInterface = createInterface(sqlite);

    const ordered = [...tasks].sort((a, b) =>
        direction === 'up'
            ? a.name.localeCompare(b.name)
            : b.name.localeCompare(a.name),
    );

    // One transaction for the whole run: if any task throws, everything
    // (including the bookkeeping rows) is rolled back.
    await sqlite.transaction(async () => {
        try {
            logger.active = false;

            // one query instead of one per task
            const applied = new Set(
                (await registry.findAll()).map(row => row.name),
            );

            for (const task of ordered) {
                const isApplied = applied.has(task.name);
                if (direction === 'up' ? isApplied : !isApplied) continue;

                await task[direction](queryInterface, sqlite);

                if (direction === 'up') {
                    await registry.create({ name: task.name });
                } else {
                    await registry.destroy({ where: { name: task.name } });
                }

                logger.active = true;
                logger.log(task.name);
                logger.active = false;
            }

            logger.active = true;
            logger.log(successMessage);
        } catch (error) {
            logger.active = true;
            logger.log(`Error running ${kind}s`);
            throw error;
        } finally {
            logger.active = true;
        }
    });
};

export async function runHooks(model, hookName, instance, options = {}) {
    const hooks = model.hooks?.[hookName] ?? [];

    for (const hook of hooks) {
        await hook(instance, options);
    }
}
