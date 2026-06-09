# DEC-RB / PoSE 三档方案部署与运行手册

## 1. 三种方案

| Profile | 协议路径 | RVE | 审计 | 真实实验要求 |
|---|---|---:|---:|---|
| `basic` | DEC-RB + RDT + TEE/VSE + PoTC | 1 或 3 | 不需要 | SGX Quote、RA-TLS、mcl BLS |
| `lite` | Basic + L1 抽样开口 + 审计投票 | 建议 3 | 建议 3 | 同上，并验证全部挑战开口 |
| `enhanced` | Lite + L2 组开口 + 关键事件 local proof | 建议 3 | 建议 3 | 必须部署真实 `ILocalProofVerifier` |

`npm run lab -- enhanced` 使用 `ResearchCryptoVerifier` 调试完整交互，只证明流程可运行。
当 `SECURE_CRYPTO=1` 时，如果没有配置真实 local-proof verifier，Enhanced 会 fail closed。

## 2. 已调通的交互过程

```text
Requester
  -> TaskSubmitted
Controller
  -> TaskAssigned(TEE, RVE committee)
RVE
  -> 下载分片、校验 bundle root、RS 重构、生成 RDT
  -> ResourceCertified
TEE-E
  -> 加载 RDT 交付包、确定性执行、生成 TL1/TL2/outCommit/PoTC
  -> TraceCommitted
Controller
  -> Basic: 直接 Accepted
  -> Lite/Enhanced: generateChallenge
Auditor
  -> Lite: L1 openings
  -> Enhanced: L1 openings + L2 group openings + critical local proofs
  -> AuditVote + aggregateVotes
Controller
  -> finalizeResult
  -> Completed + payment release
```

链上现在会拒绝以下情况：

- Lite 未提交抽中的 L1 opening 却投赞成票。
- Enhanced 缺少 L1、L2 或关键事件 local proof。
- RDT 的 task、TEE、refsRoot、bundle、位图或签名不符合任务。
- PoTC 不是由已分配 TEE 的注册地址提交。

## 3. 本地交互调试

本地调试不需要 Docker 和 SGX，推荐 Node.js 22，也支持 Node.js 20.14+。

```powershell
cd C:\path\to\decrb-protocol
npm install
npm test
npm run contracts:compile
npm run contracts:test
npm run typecheck:secure
```

分别运行三种完整流程：

```powershell
npm run lab -- basic
npm run lab -- lite
npm run lab -- enhanced
```

一键实验器会自动：

1. 启动 Hardhat 链。
2. 部署合约。
3. 注册 VSE、TEE、3 个 RVE、3 个 Auditor。
4. 启动资源方、3 个 RVE、TEE、Auditor 和 Controller。
5. 提交任务并等待状态变为 `Completed`。
6. 结束全部临时进程。

成功标志：

```json
{"event":"lab-complete","profile":"lite","status":"Completed"}
```

## 4. 服务器数量

### 4.1 只调试交互

1 台普通服务器即可，不要求 SGX：

- Hardhat/Geth/Besu 测试链
- Provider
- RVE
- TEE 软件适配器
- Auditor
- Requester/Controller

该配置不能产生真实安全实验结论。

### 4.2 Basic 真实实验最低配置

建议 7 台：

| 服务器 | 角色 | SGX |
|---|---|---|
| S1-S4 | Besu QBFT validator | 否 |
| S5 | RPC、Controller、Requester、Provider | 否 |
| S6 | TEE-E/VSE | 是 |
| S7 | RVE | 是 |

DCAP verifier 可先部署在 S1-S3，但论文中必须声明共址关系。

### 4.3 Lite/Enhanced 推荐主实验配置

建议 12 台：

| 服务器 | 角色 | SGX |
|---|---|---|
| S1-S4 | 四个 Besu QBFT validator | 否 |
| S5 | RPC、Controller、Requester、Provider、RVE Coordinator | 否 |
| S6 | TEE-E/VSE | 是 |
| S7-S9 | 三个独立 RVE | 是 |
| S10-S12 | 三个 Auditor | 否 |

DCAP verifier 可部署在 S1-S3。若要求完全独立的证明验证管理域，再增加 3 台，
总计 15 台。Enhanced 的证明生成应位于 S6 的测量边界内，不应把私有 witness
发送到普通服务器。

## 5. 哪些代码必须运行在 SGX 服务器

### TEE-E 服务器

以下内容必须位于同一个签名 Gramine 应用的测量边界内：

```text
deploy/sgx/run-tee.sh
nodes/tee-e/src/**
packages/shared/src/**
shared/build-secure/decrb-bls
RA-TLS endpoint/client
secret provisioning client
```

Enhanced 还必须包含真实 local-proof prover。

### RVE 服务器

每个 RVE 的测量边界必须包含：

```text
deploy/sgx/run-rve.sh
nodes/rve/src/**
packages/shared/src/**
shared/build-secure/decrb-bls
RA-TLS endpoint/client
secret provisioning client
```

只把 `secure/ratls` 代理放进 enclave，而让 Node.js RVE/TEE 在 enclave 外执行，
不能作为真实 TEE 实验。

Auditor、Provider、Controller、Requester、RVE Coordinator 和 Besu validator
不要求 SGX，但必须采用独立密钥和受限网络。

## 6. SGX 主机基础环境

推荐 Ubuntu 24.04 LTS，并确认：

```bash
test -e /dev/sgx_enclave
test -e /dev/sgx_provision
sudo systemctl status aesmd
```

安装并固定版本：

- Intel SGX DCAP runtime、QVL 和 PCCS
- Gramine SGX/DCAP
- Node.js 22
- CMake、GCC/Clang、OpenSSL
- herumi/mcl 固定 commit

官方资料：

- https://gramine.readthedocs.io/en/latest/installation.html
- https://github.com/gramineproject/gramine/tree/master/tools/sgx/ra-tls
- https://github.com/gramineproject/gramine/tree/master/CI-Examples/ra-tls-secret-prov
- https://github.com/intel/SGXDataCenterAttestationPrimitives

## 7. 构建 mcl

```bash
git clone https://github.com/herumi/mcl.git third_party/mcl
cd third_party/mcl
git checkout <论文记录的commit>
make -j"$(nproc)" lib/libmcl.a MCL_STATIC_CODE=1
cd ../..

cmake -S shared -B shared/build-secure \
  -DCMAKE_BUILD_TYPE=Release \
  -DDECRB_ENABLE_MCL=ON \
  -DDECRB_ALLOW_INSECURE_TEST_BACKEND=OFF \
  -DMCL_ROOT="$PWD/third_party/mcl"
cmake --build shared/build-secure --parallel
shared/build-secure/decrb-bls keygen
```

为每个 TEE/RVE/Auditor 分别生成 BLS 密钥，不要复用。

## 8. 部署 Besu QBFT

控制机生成四个 validator 配置：

```powershell
npm run network:qbft:generate
```

单机预演：

```powershell
npm run network:qbft:up
```

多机时，每台 validator 只复制：

- 相同的 `genesis.json`
- 自己的 `key` 和 `key.pub`
- validator 1 的 bootnode enode

不要把四个私钥复制到同一台生产实验服务器。RPC 8545 只允许 S5 和实验管理网访问。

## 9. 部署合约

Basic/Lite：

```bash
export RPC_URL=http://RPC_SERVER:8545
export CHAIN_ID=1337
export PRIVATE_KEY_FILE=/secure/deployer.key
export PRIVATE_KEY="$(cat "$PRIVATE_KEY_FILE")"
export SECURE_CRYPTO=1
export LOCAL_PROOF_VERIFIER=0x0000000000000000000000000000000000000000
export DCAP_VERIFIER_ADDRESSES=0xVerifier1,0xVerifier2,0xVerifier3
export DCAP_VERIFIER_THRESHOLD=2
npm run contracts:deploy:secure
```

Enhanced 必须把 `LOCAL_PROOF_VERIFIER` 换成真实验证合约地址，否则安全模式会拒绝
local proof。

将生成的 `config/contract-addresses.json` 分发到全部协议节点，并校验
`"secureMode": true`。

## 10. 注册真实节点

1. 在 RA-TLS 通道中取得 Quote。
2. 使用 Intel QVL 验证 Quote 和 collateral。
3. 拒绝 debug、过期、`CONFIG_NEEDED`、`OUT_OF_DATE` 和无效 TCB。
4. 由至少 2 个 DCAP verifier 对 evidence digest 签名。
5. 填写 `config/secure-registration.example.json`。
6. 使用实体自己的 Ethereum 密钥提交：

```bash
export RPC_URL=http://RPC_SERVER:8545
export PRIVATE_KEY_FILE=/run/decrb-secrets/ethereum.key
npm run secure:register -- /secure/rve-0-registration.json
```

7. 用合约 owner 激活：

```bash
export PRIVATE_KEY_FILE=/secure/deployer.key
npm run admin -- activate rve 0x<RVE_ID>
```

TEE、RVE 和 Auditor 分别注册，VSE 由 owner 注册并激活。

## 11. 安装多机服务

在每台协议服务器：

```bash
sudo mkdir -p /opt/decrb
sudo chown "$USER" /opt/decrb
git clone <repository> /opt/decrb
cd /opt/decrb
npm ci
sudo bash deploy/multi-host/install-service.sh
```

复制配置：

```bash
sudo cp deploy/multi-host/role.env.example /etc/decrb/tee.env
sudo chmod 600 /etc/decrb/tee.env
sudo editor /etc/decrb/tee.env
```

启动：

```bash
sudo systemctl enable --now decrb@tee
sudo journalctl -u decrb@tee -f
```

角色名为 `provider`、`rve`、`rve-coordinator`、`tee`、`auditor`、`controller`。
同一角色有多个实例时，复制 unit 或使用独立容器/VM，并给每个实例单独的 env 和密钥。

## 12. 启动顺序

1. PCCS 和三个 DCAP verifier。
2. 四个 Besu validators。
3. RPC 节点。
4. 部署合约并注册/激活实体。
5. Provider。
6. RVE Coordinator。
7. 三个 RVE。
8. TEE-E。
9. 三个 Auditor。
10. Controller。
11. Requester 提交任务。

提交命令：

```bash
export SECURITY_PROFILE=lite
export MIN_RVE_SIGNERS=3
export MIN_AUDITORS=3
npm run requester -- submit-task config/sample-task.json 0x<REFS_ROOT> lite
```

Basic 使用 `basic`、`MIN_RVE_SIGNERS=1`、`MIN_AUDITORS=0`。
Enhanced 使用 `enhanced`，并确认真实 local-proof verifier 已部署。

## 13. RA-TLS 连接

以下链路必须使用相互 RA-TLS：

- Provider -> RVE
- RVE -> Coordinator
- Coordinator/RVE -> TEE-E 的 RDT 和资源交付
- Auditor -> TEE-E opening/local-proof 服务
- Secret provisioner -> TEE/RVE enclave

应用仍访问本机回环地址，例如：

```text
RESOURCE_PROVIDER_URL=http://127.0.0.1:19443
RVE_COORDINATOR_URL=http://127.0.0.1:19444
RDT_URL=http://127.0.0.1:19445
TEE_OPENING_URL=http://127.0.0.1:19446
```

这些本机端口由 RA-TLS client proxy 转发到远程 enclave endpoint。远程普通 HTTP
端口不得暴露。

## 14. 运行前检查

普通交互：

```bash
npm run preflight -- lite
```

SGX 安全节点：

```bash
export SECURE_EXPERIMENT=1
export SECURITY_PROFILE=lite
npm run preflight -- lite
```

Enhanced preflight 还会检查 `contract-addresses.json` 中是否存在非零
`localProofVerifier`。

## 15. 论文实验必须保存

- Git commit、补丁和依赖锁文件
- Besu genesis、validator 公钥和合约地址
- mcl、Gramine、DCAP、PCCS、编译器和内核版本
- Gramine 模板、最终 manifest、SIGSTRUCT、MRENCLAVE、MRSIGNER
- 原始 Quote 哈希、QVL 结果、TCB/collateral 时间
- task seed、challenge beacon、profile 和策略文件
- 全部 JSON 日志、gas、延迟、吞吐、故障注入记录
- 错误签名、Quote replay、错误 measurement、停止 RVE/validator 等负向测试

在上述硬件验收完成前，只能声明“交互原型运行成功”，不能声明已完成真实 SGX
安全实验。
