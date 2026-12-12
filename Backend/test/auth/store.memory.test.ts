import { createMemoryAuthStore } from '../helpers/memory-auth-store.js';
import { defineAuthStoreContract } from './store-contract.js';

const store = createMemoryAuthStore();

defineAuthStoreContract('in-memory auth store', () => store);
