import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const registryPath = join(repositoryRoot, 'registry.json');
const sdkRoot = join(repositoryRoot, 'registry', 'pszx', 'sdks', 'vela-ai');

const ignoredNames = new Set([
  'node_modules',
  '.git',
  // SDK 本地预览应用只用于开发验证，不进入 registry 分发包。
  'playground',
]);

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (ignoredNames.has(entry.name)) continue;

    const absolutePath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walk(absolutePath));
      continue;
    }

    if (entry.isFile() && !entry.name.endsWith('.test.ts')) {
      files.push(absolutePath);
    }
  }

  return files;
}

function toRegistryPath(value) {
  return value.split(sep).join('/');
}

function getFileType(relativePath) {
  const extension = extname(relativePath).toLowerCase();
  if (extension === '.ts' || extension === '.tsx') return 'registry:lib';
  return 'registry:file';
}

function createFileEntry(absolutePath) {
  const relativePath = toRegistryPath(relative(sdkRoot, absolutePath));
  // 使用相对目标路径，让 shadcn 根据目标项目的 src 目录解析为 @/sdks/vela-ai。
  const target = `sdks/vela-ai/${relativePath}`;

  return {
    path: `registry/pszx/sdks/vela-ai/${relativePath}`,
    type: getFileType(relativePath),
    target,
  };
}

const registry = JSON.parse(await readFile(registryPath, 'utf8'));
const velaAiItem = registry.items?.find((item) => item.name === 'vela-ai');

if (!velaAiItem) {
  throw new Error('Registry item "vela-ai" was not found in registry.json');
}

const files = (await walk(sdkRoot)).map(createFileEntry);
velaAiItem.files = files;

await writeFile(registryPath, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
console.log(`Generated ${files.length} files for registry item "vela-ai".`);
