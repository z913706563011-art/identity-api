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
