import { describe, expect, test } from 'bun:test';
import { ICONS } from '../src/render/sprites.js';

const read = (path) => Bun.file(new URL(`../${path}`, import.meta.url)).text();
const matches = (text, pattern) => [...text.matchAll(pattern)].map(([, value]) => value);

describe('網頁結構', async () => {
    const html = await read('index.html');
    const sources = await Promise.all(['src/main.js', 'src/ui/hud.js', 'src/ui/dialogs.js'].map(read));
    const ids = matches(html, /\sid="([^"]+)"/g);

    test('程式用到的 id 都在 index.html，而且沒有重複', () => {
        const used = [...sources.flatMap((source) => matches(source, /byId\('([^']+)'\)/g)), ...['pause', 'describe', 'levels', 'sound', 'help'].map((name) => `btn-${name}`)];
        expect(used.filter((id) => !ids.includes(id))).toEqual([]);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test('無障礙屬性指向的元素都存在', () => {
        const referenced = matches(html, /\saria-(?:labelledby|describedby|controls)="([^"]+)"/g).flatMap((value) => value.split(' '));
        expect(referenced.length).toBeGreaterThan(0);
        expect(referenced.filter((id) => !ids.includes(id))).toEqual([]);
    });

    test('方向鈕與說明圖示都對應得到動作與圖形', () => {
        expect(matches(html, /\sdata-move="([^"]+)"/g).sort()).toEqual(['down', 'left', 'right', 'up', 'wait']);
        const icons = matches(html, /\sdata-icon="([^"]+)"/g);
        expect(icons[0]).toBe('player');
        expect(icons.filter((name) => !(name in ICONS))).toEqual([]);
    });

    test('字型樣式表不會擋住第一次繪製', () => {
        const [, link] = html.match(/(<link[^>]*fonts\.googleapis\.com\/css2[^>]*>)/);
        expect(link).toContain('media="print"');
        expect(link).toContain('crossorigin');
    });
});
