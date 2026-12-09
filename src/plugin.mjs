// directives/src/plugin.mjs

import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
export default (await jiti.import('./src/plugin.ts')).default
