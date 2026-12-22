import { Store } from './store.js';
new Store(new URL('../data/db.json', import.meta.url)).reset();
console.log('Demo data restored. Restart the server if it is running.');
