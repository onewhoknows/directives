#!/usr/bin/env node

// Intentionally thin entrypoint: keeps the #!/usr/bin/env node shebang out of
// binImplementation.ts so Vite/Vitest can re-transform and reset modules during
// tests without colliding with the shebang on line 1. All logic lives in
// binImplementation.ts and is covered by binImplementation.test.ts
import { binRun } from './binImplementation.ts'

await binRun()

