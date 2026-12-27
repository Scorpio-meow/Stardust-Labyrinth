export const STORAGE_KEY = 'stardust-labyrinth/save';
const SCHEMA_VERSION = 3;
const READABLE_VERSIONS = [1, 2, SCHEMA_VERSION];
const HIGHEST_LEVEL = 9999;
const RANKS = ['B', 'A', 'S'];

const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const isLevel = (n) => Number.isSafeInteger(n) && n >= 1 && n <= HIGHEST_LEVEL;

export function createProfile() {
    return {
        schemaVersion: SCHEMA_VERSION,
        activeLevel: 1,
        highestLevel: 1,
        sound: true,
        seenHelp: false,
        records: {},
        session: null
    };
}

function readRecords(raw) {
    const records = {};
    if (!raw || typeof raw !== 'object') return records;
    for (const [level, record] of Object.entries(raw)) {
        if (!isLevel(Number(level)) || !record) continue;
        const { score, turns, timeMs, rank } = record;
        if (isCount(score) && isCount(turns) && isCount(timeMs) && RANKS.includes(rank)) {
            records[level] = { score, turns, timeMs, rank };
        }
    }
    return records;
}

function readSession(raw, activeLevel) {
    if (!raw || raw.level !== activeLevel || !isCount(raw.fingerprint) || !isCount(raw.timeMs)) return null;
    if (typeof raw.moves !== 'string' || !/^[ULDRW]{1,5000}$/.test(raw.moves)) return null;
    return { level: raw.level, fingerprint: raw.fingerprint, moves: raw.moves, timeMs: raw.timeMs };
}

export function parseProfile(text) {
    const profile = createProfile();
    if (!text) return profile;
    let data;
    try {
        data = JSON.parse(text);
    } catch (error) {
        console.warn('存檔內容損壞，改用新的進度:', error);
        return profile;
    }
    if (!READABLE_VERSIONS.includes(data?.schemaVersion)) return profile;
    if (isLevel(data.highestLevel)) profile.highestLevel = data.highestLevel;
    if (isLevel(data.activeLevel)) profile.activeLevel = Math.min(data.activeLevel, profile.highestLevel);
    if (typeof data.sound === 'boolean') profile.sound = data.sound;
    if (typeof data.seenHelp === 'boolean') profile.seenHelp = data.seenHelp;
    if (data.schemaVersion !== SCHEMA_VERSION) return profile;
    profile.records = readRecords(data.records);
    profile.session = readSession(data.session, profile.activeLevel);
    return profile;
}

function beats(result, previous) {
    if (!previous) return true;
    return result.score > previous.score
        || (result.score === previous.score && result.timeMs < previous.timeMs);
}

const outranks = (rank, other) => RANKS.indexOf(rank) > RANKS.indexOf(other);

function combine(result, previous) {
    if (!previous) return result;
    const rank = outranks(result.rank, previous.rank) ? result.rank : previous.rank;
    return { ...(beats(result, previous) ? result : previous), rank };
}

function mergeProgress(profile, stored) {
    for (const [level, record] of Object.entries(stored.records)) {
        profile.records[level] = combine(record, profile.records[level]);
    }
    profile.highestLevel = Math.max(profile.highestLevel, stored.highestLevel);
}

export function updateRecord(profile, level, result) {
    const previous = profile.records[level] ?? null;
    profile.records[level] = combine(result, previous);
    profile.highestLevel = Math.max(profile.highestLevel, level + 1);
    return {
        previous,
        isRecord: beats(result, previous),
        isBetterRank: previous !== null && outranks(result.rank, previous.rank)
    };
}

export function totalScore(profile) {
    return Object.values(profile.records).reduce((sum, record) => sum + record.score, 0);
}

export class SaveStore {
    constructor(backend) {
        this.backend = backend;
    }

    load() {
        try {
            return parseProfile(this.backend?.getItem(STORAGE_KEY));
        } catch (error) {
            console.warn('讀取進度失敗:', error);
            return createProfile();
        }
    }

    save(profile) {
        try {
            mergeProgress(profile, parseProfile(this.backend?.getItem(STORAGE_KEY)));
            this.backend?.setItem(STORAGE_KEY, JSON.stringify(profile));
            return true;
        } catch (error) {
            console.warn('寫入進度失敗:', error);
            return false;
        }
    }
}
