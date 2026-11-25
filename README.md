# Identity API

使用 NestJS、TypeScript、MySQL 8 和 Redis，实现两个有序外部 ID 到固定 UUID v4 的映射。

## 前置条件与启动

运行核心 API 需要 Node.js 24 LTS、npm 和 MySQL 8。Redis 可通过 REDIS_ENABLED=false 关闭。项目采用 NestJS 11、TypeScript 5.9，依赖版本由 package-lock.json 锁定。完整测试需要连接真实 MySQL 和 Redis。

本机环境已在 Windows 与 WSL 2 配置。Windows 重启后，可运行项目上一级目录的 start-dev-services.cmd。真实连接配置另存于上一级目录的 local-development.env；本项目的 .env 已配置为 Git 忽略。

新克隆的项目按以下步骤操作，现有本机项目已配置 .env。

```powershell
npm ci
Copy-Item .env.example .env
# 编辑 .env，填写本机配置
npm run build
npm run db:migrate
npm start
```

API 默认地址为 http://localhost:3000/identities，Swagger 位于 http://localhost:3000/docs，OpenAPI JSON 位于 http://localhost:3000/docs-json。

## 数据库准备

本机已有 intern_code_test、intern_code_test_test 两个库及 intern_app 账号。其他电脑可由管理员执行以下示例，替换密码占位值，并根据连接方式确定账号 host。

```sql
CREATE DATABASE intern_code_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
CREATE DATABASE intern_code_test_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
CREATE USER 'intern_app'@'localhost' IDENTIFIED BY '<replace-with-local-password>';
GRANT ALL PRIVILEGES ON intern_code_test.* TO 'intern_app'@'localhost';
GRANT ALL PRIVILEGES ON intern_code_test_test.* TO 'intern_app'@'localhost';
```

npm run db:migrate 在 DB_NAME 指定的库中执行 database/001_create_identities.sql。初次建表脚本可重复执行。完整测试在独立的 DB_TEST_NAME 中执行同一份 SQL。

| 字段或约束       | 设计                                     |
| ---------------- | ---------------------------------------- |
| id1、id2         | VARCHAR(128)，NOT NULL，utf8mb4_0900_bin |
| userID           | CHAR(36)，UUID v4，主键                  |
| createdAt        | 自动记录创建时间                         |
| uq_identity_pair | (id1, id2) 联合唯一约束                  |

## 环境变量

| 变量                    | 用途                                       |
| ----------------------- | ------------------------------------------ |
| PORT                    | HTTP 端口，默认 3000                       |
| DB_HOST / DB_PORT       | MySQL 地址和端口，默认 127.0.0.1 / 3306    |
| DB_NAME                 | 运行数据库，必填                           |
| DB_TEST_NAME            | 独立测试库，与 DB_NAME 不同且以 _test 结尾 |
| DB_USER / DB_PASSWORD   | 项目账号与密码，必填                       |
| REDIS_ENABLED           | true 或 false，默认 true                   |
| REDIS_HOST / REDIS_PORT | 默认 127.0.0.1 / 6379                      |
| REDIS_PASSWORD          | 按 Redis 配置填写                          |
| CACHE_TTL_SECONDS       | 默认 300 秒，范围 1–86400                  |
| MYSQL_ROOT_PASSWORD     | 仅用于 Compose 初始化 MySQL，需另行设置    |

真实凭据放在 .env 或部署环境变量中，.env.example 仅提供空值。环境变量优先于 Node 的 --env-file 内容。

## 接口示例与约定

POST /identities，Content-Type 为 application/json。

```json
{ "id1": "ABC123", "id2": "XYZ456" }
```

首次创建和后续查询统一返回 HTTP 200。

```json
{ "userID": "550e8400-e29b-41d4-a716-446655440000" }
```

PowerShell 调用示例。

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/identities -ContentType application/json -Body '{"id1":"ABC123","id2":"XYZ456"}'
```

两个 ID 必须各为 1–128 个 Unicode 标量的良构字符串，至少包含一个非空白字符。额外字段会被拒绝。大小写及前后空格保持原样。A、a 和 A 后带空格是不同 ID；(A,B) 和 (B,A) 是不同的有序组合。

| 情况                                                  | HTTP 状态         |
| ----------------------------------------------------- | ----------------- |
| 新组合或已有组合                                      | 200               |
| 缺字段、类型错误、纯空白、超长、额外字段或损坏的 JSON | 400               |
| 请求期间数据库不可用                                  | 503               |
| 其他未预期应用错误                                    | NestJS 受控的 500 |

错误响应不包含 SQL、密码或内部堆栈。启动时验证 MySQL 连接，失败时明确退出，恢复数据库后可重新启动。

## 并发与 Redis 设计

先查询 MySQL。没有记录时生成 UUID v4 并插入，由联合唯一约束保证同一组合只有一行。插入发生重复键冲突时，再次查询同一组合并返回已经提交的编号。如果该组合仍不存在，不能把冲突视作成功，例如 UUID 主键碰撞会返回受控错误。查询采用自动提交，避免旧事务快照。

Redis 仅缓存成功存入 MySQL 的 UUID，key 为 identity:v1:<数据库名>:<SHA-256(JSON.stringify([id1,id2]))>，避免分隔符歧义，隔离开发库与测试库。默认 TTL 为 300 秒。

缓存缺失、格式损坏或 Redis 不可用时回查 MySQL。Redis 在后台重连，使用 500ms 命令超时、有限队列并关闭离线排队。缓存连接和写入失败不改变 MySQL 结果。API 中的映射不可变；管理员手动改动数据库记录时，应清理对应缓存或等待 TTL 到期。

## 测试与交叉验证

```powershell
npm test
npm run format:check
```

测试先用项目内 TypeScript 编译，再由 Jest + Supertest 调用实际编译产物。独立查询 MySQL，核对 HTTP 返回的 UUID、记录内容与行数。测试拒绝与开发库同名或没有 _test 后缀的测试库，只清理本次运行生成的数据和缓存 key。

覆盖新建、重复、不同和交换组合、大小写与空格、Unicode 边界、SQL 字符串输入、非法请求、20 并发请求、应用重启、缓存命中与失效、缓存损坏、Redis 连接失败及 OpenAPI。数据库故障与 UUID 碰撞通过狭窄的底层方法替换注入，其余核心场景使用真实服务。

示例请求可独立执行以下查询，确认只有一行且 userID 与两次响应一致。

```sql
SELECT id1, id2, userID FROM identities
WHERE id1 = 'ABC123' AND id2 = 'XYZ456';
```

实际执行结果持续记录在 docs/DEVELOPMENT_LOG.md。

## Docker Compose

本机已在 WSL 2 Ubuntu 中安装 Docker Engine 29.1.3、Compose 2.40.3 和 Buildx 0.30.1。生产镜像构建及 9 项容器运行验证已通过，包括停机恢复、20 并发和保留卷的整栈重建。结果见开发日志最后的 Docker 验证记录。

在 Windows 中使用本机 Docker 时，先从项目目录进入 Ubuntu，并确认当前目录中有 compose.yaml，然后执行本节的 Compose 命令。

```powershell
wsl -d Ubuntu -u root
```

需要 Docker Engine 和 Compose 插件。先在 .env 设置 DB_NAME、DB_USER、DB_PASSWORD、REDIS_PASSWORD、MYSQL_ROOT_PASSWORD。

```powershell
docker compose up --build -d
```

Compose 包含 API、MySQL 8.4、Redis。API 位于 http://localhost:3001/identities，文档位于 http://localhost:3001/docs。MySQL 和 Redis 通过容器网络供 API 连接，MySQL 数据存于具名卷。MySQL 官方镜像首次启动时创建账号、DB_NAME 并执行挂载的初始建表 SQL。

完整测试仍需按“数据库准备”配置独立的 DB_TEST_NAME。复用已有数据卷时，修改环境变量不会自动重建已有账号或密码。Docker 的实际验证范围见开发日志。

## 目录与记录

- src/identities 保存 Controller、DTO、Service 和 Redis 缓存。
- src/database.service.ts 负责参数化 SQL。
- src/config.ts 负责配置校验。
- database 保存初始建表 SQL。
- test 保存集成测试。
- docs/sequence.mmd 展示时序。
- docs/DEVELOPMENT_LOG.md 记录决策、排错、测试结果和交付状态。

项目采用本地 Git 提交。远程仓库地址可在确定提交目的地后配置。
