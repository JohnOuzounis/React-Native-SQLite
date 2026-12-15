import { sqlite } from './database';
import migrations from '../migrations';
import seeders from '../seeders';

// Opt-in destructive reset for local development only:
//   EXPO_PUBLIC_RESET_DB=true
const RESET_DB = __DEV__ && process.env.EXPO_PUBLIC_RESET_DB === 'true';

const run = async () => {
    await sqlite.connect(process.env.EXPO_PUBLIC_DB_NAME);

    if (RESET_DB) {
        await sqlite.seedUndo(seeders);
        await sqlite.migrateUndo(migrations);
    }

    await sqlite.migrate(migrations);

    // demo data: development builds only
    if (__DEV__) {
        await sqlite.seed(seeders);
    }

    await sqlite.sync();
    return sqlite;
};

let pending = null;

// Idempotent: StrictMode / remounts share one connection + migration run.
// Errors propagate to DbProvider instead of being swallowed.
export const connectToDb = () => {
    if (!pending) {
        pending = run().catch(error => {
            pending = null;
            throw error;
        });
    }
    return pending;
};
