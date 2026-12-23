import {defineConfig} from "@playwright/test"
export default defineConfig({testDir:"tests",use:{channel:process.platform==="win32"?"msedge":undefined},reporter:"list"})
