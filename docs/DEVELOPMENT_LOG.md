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
