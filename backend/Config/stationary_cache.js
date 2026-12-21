class SimpleCache {
    constructor(ttl = 15_000) {
        this.store = new Map();
        this.ttl = ttl;
    }

    get(key) {
        const entry = this.store.get(key);
        if (!entry) return null;
        if (Date.now() >= entry.expiresAt) {
            this.store.delete(key);
            return null;
        }
        return entry.value;
    }

    set(key, value, ttl = this.ttl) {
        this.store.set(key, {
            value,
            expiresAt: Date.now() + ttl,
        });
    }

    invalidate(key) {
        this.store.delete(key);
    }

    invalidatePrefix(prefix) {
        for (const key of this.store.keys()) {
            if (key.startsWith(prefix)) this.store.delete(key);
        }
    }

    invalidateLists() {
        this.invalidatePrefix('stationary:list:');
    }

    invalidateAll() {
        this.store.clear();
    }
}

const stationaryCache = new SimpleCache();

function invalidateStationaryCache(id = null) {
    stationaryCache.invalidateLists();
    if (id !== null) stationaryCache.invalidate(`stationary:item:${id}`);
    else stationaryCache.invalidatePrefix('stationary:item:');
}

module.exports = {
    stationaryCache,
    invalidateStationaryCache,
};
