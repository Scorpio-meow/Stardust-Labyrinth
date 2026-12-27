const noop = () => {};

export function fakeContext() {
    return new Proxy({}, { get: (target, name) => target[name] ?? noop, set: (target, name, value) => { target[name] = value; return true; } });
}

class FakeElement extends EventTarget {
    constructor(page, id = '') {
        super();
        this.page = page;
        this.id = id;
        this.dataset = {};
        this.style = { setProperty: (name, value) => { this.style[name] = value; } };
        this.classList = { toggle: noop, add: noop, remove: noop };
        this.children = [];
        this.log = [];
        this.text = '';
        this.open = false;
        this.returnValue = '';
        this.clientWidth = 30;
        this.hidden = false;
        this.attributes = {};
        this.offsetHeight = 60;
    }

    get textContent() {
        return this.children.length > 0 ? this.children.map((child) => child.textContent).join('') : this.text;
    }

    set textContent(value) {
        this.children = [];
        this.text = value;
        this.log.push(value);
    }

    get parentElement() {
        return this.parent ??= new FakeElement(this.page);
    }

    get firstElementChild() {
        return this.children[0] ?? (this.first ??= new FakeElement(this.page));
    }

    append(...nodes) {
        this.children.push(...nodes);
    }

    replaceChildren(...nodes) {
        this.children = nodes;
    }

    remove() {}

    setAttribute(name, value) {
        this.attributes[name] = value;
    }

    getContext() {
        return fakeContext();
    }

    querySelector(selector) {
        if (selector !== '[aria-current]') return null;
        return this.children.flatMap((item) => item.children).find((node) => 'aria-current' in node.attributes) ?? null;
    }

    getBoundingClientRect() {
        return { left: 0, top: 0, right: 0, bottom: 0 };
    }

    scrollIntoView() {}

    closest() {
        return null;
    }

    querySelectorAll() {
        return [];
    }

    focus() {
        this.page.activeElement = this;
    }

    click() {
        this.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
    }

    showModal() {
        this.open = true;
        this.page.openDialog = this;
    }

    close(value = '') {
        this.open = false;
        this.page.openDialog = null;
        this.returnValue = value;
        this.dispatchEvent(new Event('close'));
    }
}

class FakeDocument extends EventTarget {
    constructor() {
        super();
        this.elements = new Map();
        this.openDialog = null;
        this.activeElement = null;
        this.visibilityState = 'visible';
        this.documentElement = new FakeElement(this);
    }

    getElementById(id) {
        if (!this.elements.has(id)) this.elements.set(id, new FakeElement(this, id));
        return this.elements.get(id);
    }

    createElement() {
        return new FakeElement(this);
    }

    querySelector(selector) {
        if (selector === 'dialog[open]') return this.openDialog;
        if (selector === 'dialog[open] [data-status]' && this.openDialog) return this.getElementById(`${this.openDialog.id}-status`);
        return null;
    }
}

export function installDom({ width, height, stored }) {
    const document = new FakeDocument();
    const storage = new Map(Object.entries(stored));
    const window = Object.assign(new EventTarget(), {
        devicePixelRatio: 1,
        localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
        matchMedia: () => Object.assign(new EventTarget(), { matches: true })
    });
    const replaced = {
        window,
        document,
        Element: FakeElement,
        requestAnimationFrame: (callback) => setTimeout(() => callback(performance.now()), 0),
        ResizeObserver: class {
            constructor(callback) {
                this.callback = callback;
            }

            observe() {
                this.callback([{ contentRect: { width, height } }]);
            }
        }
    };
    const realNow = performance.now;
    let skipped = 0;
    const originals = Object.fromEntries(Object.keys(replaced).map((name) => [name, globalThis[name]]));
    Object.assign(globalThis, replaced);
    return {
        el: (id) => document.getElementById(id),
        press: (code, symbol = code) => {
            for (const type of ['keydown', 'keyup']) {
                window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key: symbol }));
            }
        },
        skip: (ms) => {
            skipped += ms;
            performance.now = () => realNow.call(performance) + skipped;
        },
        focused: () => document.activeElement?.id,
        dialog: () => document.openDialog?.id ?? null,
        saved: (key) => JSON.parse(storage.get(key)),
        restore: () => {
            performance.now = realNow;
            Object.assign(globalThis, originals);
        }
    };
}
