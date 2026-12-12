import { rm } from 'node:fs/promises';
// Old AI Studio screenshots, demo HTML and recordings aren't part of the app.
await rm(new URL('../android/app/src/main/assets/public/assets/aistudio',import.meta.url), { recursive:true,force:true });
