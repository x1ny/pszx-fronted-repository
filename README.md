# pszx-frontend-repository

公司内网私有 shadcn registry，消费方命名空间为 **`@pszx`**。纯仓库形态：只存组件源码 + `registry.json`，通过 `shadcn build` 产出静态 JSON，交由内网 Nginx 托管。无鉴权，靠内网边界隔离。

## 目录结构

```
registry.json                    # registry 入口，所有 item 在此声明
registry/pszx/
  lib/                           # registry:lib
  hooks/                         # registry:hook
  components/                    # registry:component
public/r/                        # shadcn build 产物（已 gitignore）
```

## 开发流程

```bash
pnpm install
```

### 1. 新增一个组件

在 `registry/pszx/` 下写源码。**导入路径要按消费方装完后的路径写**，例如 `@/lib/utils`、`@/hooks/xxx` —— 本仓库的 `tsconfig.json` 已把这些别名映射到 `registry/pszx/` 对应目录，所以本地类型检查同样成立。

### 2. 在 `registry.json` 注册

```json
{
  "name": "copy-button",
  "type": "registry:component",
  "title": "Copy Button",
  "description": "一键复制按钮。",
  "dependencies": ["lucide-react"],
  "registryDependencies": ["@pszx/utils", "@pszx/use-copy-to-clipboard"],
  "files": [
    {
      "path": "registry/pszx/components/copy-button.tsx",
      "type": "registry:component",
      "target": "@components/copy-button.tsx"
    }
  ]
}
```

- `dependencies`：npm 包，CLI 会自动安装。
- `registryDependencies`：**引用本 registry 的 item 必须写全 `@pszx/xxx`**。只写裸名（如 `utils`）会被 CLI 当成 shadcn 官方 registry 的组件去 `ui.shadcn.com` 拉取，报 "item was not found"。要引用官方组件时才写裸名，如 `["button", "@pszx/utils"]`。
- `target` 占位符：`@lib/`、`@hooks/`、`@components/`、`@ui/`，解析为消费方 `components.json` 里配置的实际路径。

### 3. 构建与自查

```bash
pnpm typecheck   # 类型检查组件源码
pnpm build       # 产出 public/r/*.json
pnpm registry:list  # 列出构建结果中的所有 item
```

## 发布到 Nginx

`pnpm build` 后把 `public/r` 整个目录同步到 Nginx 静态目录：

```nginx
server {
    listen 80;
    server_name registry.内网域名;

    location /r/ {
        alias /var/www/pszx-registry/r/;
        default_type application/json;
        add_header Cache-Control "no-cache";
    }
}
```

发布后确认可访问：`http://<host>/r/registry.json`。

> 部署地址确定后，记得把 `registry.json` 里的 `homepage` 从 `http://REPLACE_WITH_NGINX_HOST` 改成真实地址。

## 消费方接入

在业务项目的 `components.json` 里加 `registries`：

```json
{
  "registries": {
    "@pszx": "http://<host>/r/{name}.json"
  }
}
```

然后：

```bash
pnpm dlx shadcn@latest add @pszx/copy-button
```

其他命令：

```bash
pnpm dlx shadcn@latest list @pszx                    # 列出全部组件
pnpm dlx shadcn@latest view @pszx/copy-button        # 安装前查看内容
pnpm dlx shadcn@latest add @pszx/copy-button --dry-run
```

## Nginx 部署前，如何本地试用

**推荐做法：起一个本地静态服务，把它当成 Nginx。**

在本仓库：

```bash
pnpm preview        # = pnpm build && serve public -l 4000
```

在业务项目的 `components.json` 里临时指向本地：

```json
{ "registries": { "@pszx": "http://localhost:4000/r/{name}.json" } }
```

然后正常使用，行为与部署后完全一致：

```bash
pnpm dlx shadcn@latest add @pszx/copy-button
```

### 关于"直接传本地文件路径"（实测结论，有坑）

`shadcn add ./xxx.json` 这种本地文件用法确实存在，但对本 registry **基本不可用**，三点实测结果：

| 用法 | 结果 |
| --- | --- |
| `add D:\...\copy-button.json`（Windows 绝对路径） | ✗ 报 `unknown scheme` |
| `add ./utils.json`（相对路径，item 无 `registryDependencies`） | ✓ 成功 |
| `add ./copy-button.json`（相对路径，item 含 `@pszx/...` 依赖） | ✗ 报 `Unknown registry "@pszx"` |
| `components.json` 的 `registries` 填本地路径 | ✗ 报 `unknown scheme`，该字段只接受 http(s) |

原因：只要 item 的 `registryDependencies` 里出现 `@pszx/xxx`，CLI 就必须能解析 `@pszx` 这个命名空间，而它只能来自 `components.json` 里的 http(s) URL。所以除了少数无依赖的独立 item，本地文件路径这条路走不通 —— 用上面的本地静态服务方案。

## 组件编写约定

与现有业务项目的 `components.json` 对齐：

| 项 | 值 |
| --- | --- |
| style | `base-nova` |
| baseColor | `neutral`，`cssVariables: true` |
| 图标库 | `lucide-react` |
| 语言 | TypeScript（`tsx: true`，`rsc: false`） |
| 样式 | Tailwind v4 |
| className 合并 | `cn()`，来自 `@/lib/utils` |

## 已知坑

`pnpm-workspace.yaml` 里的 `overrides.zod` 不要删。shadcn@4 声明 `zod ^3.24.1`，但其内嵌的 `@modelcontextprotocol/sdk` 要求 `^3.25 || ^4.0`；不锁定会解析到 3.24.1，`shadcn build` 直接报 `ERR_PACKAGE_PATH_NOT_EXPORTED: 'zod/v4'`。
