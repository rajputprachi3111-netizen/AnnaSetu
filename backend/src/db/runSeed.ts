import 'dotenv/config';
import { createStore } from './index.js';

const store = createStore();
await store.init();
await store.seed();
console.log('Seeded Food Donation Connect database successfully.');
await store.close();
