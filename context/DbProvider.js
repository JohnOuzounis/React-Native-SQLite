import React, { createContext, useContext, useState, useEffect } from 'react';

const DbContext = createContext(null);

export const DbProvider = ({ createDatabase, fallback, children }) => {
    const [db, setDb] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        let cancelled = false;

        createDatabase()
            .then(database => {
                if (!cancelled) setDb(database);
            })
            .catch(err => {
                if (!cancelled) setError(err);
            });

        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // surface init failures to the nearest error boundary instead of loading forever
    if (error) throw error;

    if (!db) {
        if (typeof fallback === 'function')
            return fallback({ message: 'Loading...' });
        return fallback ?? null;
    }

    return <DbContext.Provider value={db}>{children}</DbContext.Provider>;
};

export const useDb = () => {
    const context = useContext(DbContext);
    if (context === null) {
        throw new Error('useDb must be used within a DbProvider');
    }
    return context;
};

export default { DbProvider, useDb };
