// 列出 public/r 构建产物中的所有 registry item。
// 注：`shadcn list` 只接受 @namespace 或 http URL，不支持本地路径，故自行读取。
import { readFile } from "node:fs/promises"

const path = new URL("../public/r/registry.json", import.meta.url)

let registry
try {
  registry = JSON.parse(await readFile(path, "utf8"))
} catch {
  console.error("找不到 public/r/registry.json，请先运行 pnpm build。")
  process.exit(1)
}

console.log(`\n${registry.name}  (${registry.items.length} items)\n`)
for (const item of registry.items) {
  console.log(`  ${item.name.padEnd(24)} ${item.type.padEnd(22)} ${item.title ?? ""}`)
}
console.log()
