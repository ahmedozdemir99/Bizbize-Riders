import { copyFile,rm } from 'node:fs/promises';
// Old AI Studio screenshots, demo HTML and recordings aren't part of the app.
await rm(new URL('../android/app/src/main/assets/public/assets/aistudio',import.meta.url), { recursive:true,force:true });

// Local-only entry point for the non-exported call activity, never part of the web deploy.
await copyFile(new URL('../android/app/src/main/assets/public/index.html',import.meta.url),
  new URL('../android/app/src/main/assets/public/riders-locked-call.html',import.meta.url));
