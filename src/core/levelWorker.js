import { generateLevel } from './generator.js';

self.addEventListener('message', ({ data: { number } }) => {
    try {
        self.postMessage({ level: generateLevel(number) });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
});

self.postMessage({ ready: true });
