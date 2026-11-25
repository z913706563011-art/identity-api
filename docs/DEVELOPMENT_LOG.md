# 开发日志

所有时间按 Asia/Shanghai 记录。只记录实际执行的动作和验证结果，尚未验证的内容会明确注明。

## 2026-11-25 · 阶段 0：需求与环境

- 用户授权按照之前方案开始开发并记录日志。
- 已有环境：Node.js 24.22.3、npm 11.19.1，WSL 2 MySQL 8.4.13、Redis 8.0.5。
- 新建项目于 `outputs/identity-api`，独立 Git 仓库，不涉及已有代码。
- 技术选择：NestJS、TypeScript、mysql2 参数化 SQL、Redis、Jest + Supertest。选择 CommonJS，集成测试调用实际编译产物，避免测试转译行为与生产编译不同。
- 开发顺序：定义接口 → 建表 → 核心 API → 异常与并发 → Redis → 文档与交付。
- Redis 与 MySQL 的开发库、测试库分别使用隔离缓存命名空间。测试只清理本次运行生成的数据。
- 约定：`POST /identities` 接收 `id1`、`id2`；两者为 1–128 个字符的字符串，拒绝纯空白，保留大小写与空格，不自动裁剪。新旧组合统一返回 HTTP 200 和 `{ userID }`。
- 当前验证：环境已实测通过；业务接口尚未实现。
  依赖安装记录：npm 首次安装提示 @nestjs/swagger 12.1.2 的 TypeScript peer 范围为 5/6，与全局 TypeScript 7 不一致。项目改用兼容的 TypeScript 6.0.3，并采用 Node16 模块解析；未使用强制忽略依赖冲突。
  编译兼容记录：NestJS 12 的官方包已采用 ESM，与计划中的 CommonJS/Jest 路线不符，首次构建因此未进入业务测试。锁定 NestJS 11 + Swagger 11 + TypeScript 5.9.3，保持成熟的 CommonJS 路线；上述 TypeScript 6 选择被本项替代。
  测试启动记录：Jest 隔离的 process.env 未读取到在测试内部调用 process.loadEnvFile 加载的变量。改为在 Node 启动 Jest 前使用 --env-file-if-exists=.env 加载配置，保留测试库名称和开发库隔离检查。

## 阶段 1：核心接口

- RED：20 个集成测试均因 POST /identities 返回 404 而失败，构建已成功。
- 实现 Controller/DTO、Service、参数化 SQL、MySQL 建表脚本和迁移命令。
- 数据库使用 utf8mb4_0900_bin，保留大小写和尾部空格差异；(id1,id2) 联合唯一。
- 并发插入冲突后重新读取该组合，不能查询到组合时仍作为错误处理。
- GREEN：npm test 编译成功，20/20 集成测试通过；开发库 db:migrate 成功。

## 阶段 2：Redis 与错误处理

- RED：29 项测试中 25 项通过，4 项因 Redis 中没有缓存条目而按预期失败。
- Redis 仅缓存已提交的 UUID，key 使用数据库名和有序 ID 数组的 SHA-256，设置 TTL。
- Redis 后台重连，启动不等待；命令超时 500ms，离线队列关闭。缓存缺失、损坏或不可用时回查 MySQL。
- 增加数据库异常后恢复、UUID 主键冲突、损坏 JSON 和 OpenAPI 的验收。
- GREEN：29/29 项集成测试通过，真实 MySQL 与 Redis、HTTP 响应和数据库内容交叉核验通过。数据库错误注入仅替换底层读方法，其余核心场景使用真实数据库。

## 阶段 3：独立代码审查与回归修复

- 审查发现 Unicode 变体选择符的长度、孤立 UTF-16 代理，以及 Redis 只限制排队而不限制响应阶段的边界。
- 自查发现端口占用时需要释放启动阶段已打开的资源。
- RED：新增回归后 39 项中 7 项按预期失败，32 项通过。
- 分别修复良构 Unicode 标量计数、Redis GET/SET 全等待阶段 500ms deadline、listen 失败关闭连接；三个定向回归组通过。
- 修正回归测试夹具，保证任一输入字段被替换后另一字段仍含本次运行前缀，以便可靠清理。

## 阶段 4：交付前复验

- 全套 39/39 测试通过，包括审查发现问题的回归测试。
- 实际 Node 服务已启动于 http://localhost:3000；示例请求两次返回同一 UUID，独立 SQL 核对一行且编号相同；缺参返回 400，OpenAPI JSON 返回 200。
- Compose YAML 解析通过；本机没有 Docker Engine，容器构建及启动尚未实测。
- npm audit --omit=dev 报告生产依赖已知漏洞为 0。工作树拟提交文件和完整 Git 历史未发现本机实际密码；.env、node_modules 和 dist 均未被跟踪。
- 已清理复现 Unicode 缺陷时写入测试库的确切夹具记录；此后测试均按本次运行前缀清理。

## 2026-11-25 22:23:04 +08:00 · 本轮完成记录

- 从本地 Git 创建全新目录后，npm ci --ignore-scripts、build、db:migrate、完整 39 项测试和格式检查全部通过；克隆目录 Git 工作树干净。
- 当前业务代码已完成：POST API、校验、MySQL 持久化、联合唯一约束、并发回查、Redis 缓存及降级、Swagger/OpenAPI。
- 当前本机演示服务在 http://localhost:3000，Swagger 位于 /docs。后台进程 PID 记录于工作区 work/environment-setup/identity-server.pid。
- 已交付 README、环境示例、建表 SQL、测试、时序图、Dockerfile 和 Compose。
- 已知未验证项：Docker 容器构建与启动，因本机没有 Docker Engine。
- 待提交项：尚未配置远程 Git 地址；所有实现与日志先保存在本地功能分支。

## 2026-11-25 23:00:23 +08:00 · Docker 实机验证完成

- 根据用户追加要求安装并启动 Ubuntu 软件源中的 Docker Engine 29.1.3、Compose 2.40.3、Buildx 0.30.1，采用 overlayfs 与 cgroup v2。
- 为 MySQL 容器生成随机 root 密码，仅保存在已忽略的本机 .env 中。
- docker compose config --quiet 通过，实际生产 Dockerfile 镜像构建成功。
- docker compose up -d --wait 启动 API、MySQL 8.4 和 Redis；后两项健康检查均通过。API 映射为 http://localhost:3001，Swagger 位于 /docs。
- 初次验证过程中，同步执行 Docker CLI 后测试客户端复用空闲 HTTP 连接出现 fetch failed。独立 Windows/Ubuntu HTTP 探测均为 200，应用容器未重启。验证脚本改为每次请求新建连接后，全套验收通过，业务代码无需修改。

| 容器验收场景                             | 实际结果                                         |
| ---------------------------------------- | ------------------------------------------------ |
| 同一组 ID 请求两次，独立查询容器内 MySQL | 两次 200、同一 UUID、库中一行且编号相同          |
| 20 个相同新请求同时到达                  | 全部 200、一个 UUID、MySQL 一行                  |
| 缺少必填参数                             | 400                                              |
| Redis 记录、TTL 与删除缓存后回查         | 缓存编号等于落库编号、TTL 有效、回查仍返回原编号 |
| 停止 Redis 容器后请求新组合              | API 200，正确写入 MySQL                          |
| 恢复 Redis 容器                          | 客户端自动重连，缓存恢复                         |
| 移除整套容器后保留具名卷重新创建         | 原 UUID 和唯一记录保留                           |
| 应用镜像运行账号                         | node 用户，UID 1000，Node.js 24.22.3             |
| OpenAPI JSON                             | 200，包含实际 POST 路由                          |

- 本项更新替代此前“Docker 尚未实测”的状态。9/9 项容器验收全部通过，容器保留运行供本机查看。
- 远程 Git 仓库仍未配置；本次仅修改说明和验证日志，业务代码保持已通过的版本。
