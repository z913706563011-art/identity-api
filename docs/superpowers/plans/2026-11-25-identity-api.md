# Identity API Implementation Plan

> 在当前会话逐项实现，每阶段记录开发日志，运行真实验证并提交 Git。

**目标**：同一组 id1、id2 始终返回 MySQL 中持久化的 UUID v4。

**架构**：Controller/DTO 负责 HTTP 与校验，Service 负责查询和创建，DatabaseService 负责参数化 SQL，IdentityCache 负责可失效的 Redis 缓存。MySQL 联合唯一约束保证数据一致性。

**依据**：用户提供的 Code Test.pdf 第 1–7 页及会话中的分层方案。

## 任务与交付

- [x] 工程、配置、Git：可编译项目、锁文件、配置示例、日志。
- [x] 核心 API 与 MySQL：先验证请求测试返回 404，再实现查询/创建、唯一约束和输入校验。验收新组合、重复、不同组合、边界输入和 SQL 注入样式输入。
- [x] 错误与并发：验证错误不暴露内部信息、20 个相同新请求只产生一行，大小写和空格规则一致。
- [x] Redis：失效和不可用时从 MySQL 获取；验证重启、缓存损坏与故障恢复；缓存只保存已落库的编号。
- [x] 文档与交付：README、配置、时序图、Swagger、Docker；完整编译、测试、格式、Git 凭据审查与实际 HTTP 冒烟。

## 审查重点

- 两个 ID 作为有序组合，(A,B) 与 (B,A) 不混为一谈。
- UUID 唯一键冲突仅在查到相同 ID 组合后才能作为成功处理。
- MySQL 比较规则与缓存 key 对大小写、尾部空格保持一致。
- Redis 不可用不能阻塞启动或破坏数据库结果。
- 测试不得修改开发库，真实凭据不得进入 Git。

验证范围：本机 WSL 路线及全新 Git 克隆复验均通过。Dockerfile 与 Compose 已交付并静态检查，因本机没有 Docker Engine，容器构建和启动仍待实测。远程 Git 仓库尚未配置。
